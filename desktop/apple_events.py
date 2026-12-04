"""On macOS the packed app takes links of bewerbungsbegleiter:// as Apple Events itself (#468, G137).

Launch Services hands a link to the app declared for the scheme (CFBundleURLTypes in bewerbungsbegleiter.spec) as a
GURL event: to the running app, or to the app it starts. Another account reads every process's arguments with `ps`,
so the link must never become one: no second start with the link as argument, no `open --args`, and no
`argv_emulation` of PyInstaller, which would turn the event into an argument (the spec keeps it off). Instead the main
thread runs AppKit's event loop, which delivers the event to a handler here, and the server runs in a thread.

Through ctypes and the Objective-C runtime, so the app needs no new package: a small class registered at runtime is
both the handler of the GURL event and the application's delegate, which says when the launch is done. Links that come
with the launch are handled before that, as AppKit delivers them during the launch.
"""
import ctypes
import logging
import sys
import threading
from typing import Callable

log = logging.getLogger("bewerbungsbegleiter")

# Full paths: dyld finds them in its shared cache, also from a packed app where find_library may not search
OBJC = "/usr/lib/libobjc.A.dylib"
APPKIT = "/System/Library/Frameworks/AppKit.framework/AppKit"
CLASS_NAME = b"BewerbungsbegleiterLinkEmpfang"
LINK_SELECTOR = "handleLink:withReplyEvent:"
WILL_LAUNCH_SELECTOR = "applicationWillFinishLaunching:"
LAUNCHED_SELECTOR = "applicationDidFinishLaunching:"


def four_chars(text: str) -> int:
    """An Apple Event code such as 'GURL' as the number AppKit takes."""
    return int.from_bytes(text.encode("ascii"), "big")


INTERNET_EVENT = four_chars("GURL")
GET_URL = four_chars("GURL")
DIRECT_OBJECT = four_chars("----")

_LINK_IMP = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)
_NOTE_IMP = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)


def wanted(platform: str = sys.platform, frozen: bool | None = None) -> bool:
    """Only the packed app on macOS: from the repo there is no bundle that Launch Services could send a link to."""
    packed = getattr(sys, "frozen", False) if frozen is None else frozen
    return platform == "darwin" and bool(packed)


class Runtime:
    """The Objective-C runtime as far as this module needs it."""

    def __init__(self) -> None:
        self.objc = ctypes.cdll.LoadLibrary(OBJC)
        ctypes.cdll.LoadLibrary(APPKIT)  # brings Foundation along
        for name, restype, argtypes in (
                ("objc_getClass", ctypes.c_void_p, [ctypes.c_char_p]),
                ("sel_registerName", ctypes.c_void_p, [ctypes.c_char_p]),
                ("objc_allocateClassPair", ctypes.c_void_p, [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t]),
                ("objc_registerClassPair", None, [ctypes.c_void_p]),
                ("class_addMethod", ctypes.c_bool, [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p])):
            function = getattr(self.objc, name)
            function.restype, function.argtypes = restype, argtypes
        self._send_address = ctypes.cast(self.objc.objc_msgSend, ctypes.c_void_p).value

    def cls(self, name: str) -> int:
        return self.objc.objc_getClass(name.encode("ascii"))

    def sel(self, name: str) -> int:
        return self.objc.sel_registerName(name.encode("ascii"))

    def send(self, restype, receiver, selector: str, *typed: tuple) -> object:
        """objc_msgSend with the exact prototype of this message, as arm64 needs it; typed = (ctypes type, value)."""
        prototype = ctypes.CFUNCTYPE(restype, ctypes.c_void_p, ctypes.c_void_p, *(kind for kind, _ in typed))
        return prototype(self._send_address)(receiver, self.sel(selector), *(value for _, value in typed))

    def text_of(self, event: int) -> str:
        """The link in a GURL event: its direct object as a string."""
        descriptor = self.send(ctypes.c_void_p, event, "paramDescriptorForKeyword:", (ctypes.c_uint32, DIRECT_OBJECT))
        string = self.send(ctypes.c_void_p, descriptor, "stringValue") if descriptor else None
        raw = self.send(ctypes.c_char_p, string, "UTF8String") if string else None
        if not raw:
            raise ValueError("Das Ereignis enthält keinen Link.")
        return raw.decode("utf-8")


_runtime: Runtime | None = None
_class: int | None = None
_receivers: dict[int, "Receiver"] = {}  # by the address of the object AppKit calls


def runtime() -> Runtime:
    global _runtime
    if _runtime is None:
        _runtime = Runtime()
    return _runtime


def _receiver_of(this: int | None) -> "Receiver | None":
    return _receivers.get(this) if this else None


@_LINK_IMP
def _on_link(this, _selector, event, _reply) -> None:
    receiver = _receiver_of(this)
    if receiver is None:
        return
    try:
        link = runtime().text_of(event)
    except (ValueError, UnicodeDecodeError, OSError) as error:
        log.warning("Link vom System nicht lesbar (%s)", type(error).__name__)
        return
    receiver.call(receiver.on_link, link)


@_NOTE_IMP
def _on_will_launch(this, _selector, _note) -> None:
    receiver = _receiver_of(this)
    if receiver is not None:
        receiver.listen()  # Apple's advice: install the handler before the launch is done, so the first link arrives


@_NOTE_IMP
def _on_launched(this, _selector, _note) -> None:
    receiver = _receiver_of(this)
    if receiver is not None:
        receiver.call(receiver.on_launched)


def _handler_class(found: Runtime) -> int:
    global _class
    if _class is None:
        made = found.objc.objc_allocateClassPair(found.cls("NSObject"), CLASS_NAME, 0)
        for selector, imp, types in ((LINK_SELECTOR, _on_link, b"v@:@@"), (WILL_LAUNCH_SELECTOR, _on_will_launch, b"v@:@"),
                                     (LAUNCHED_SELECTOR, _on_launched, b"v@:@")):
            found.objc.class_addMethod(made, found.sel(selector), ctypes.cast(imp, ctypes.c_void_p), types)
        found.objc.objc_registerClassPair(made)
        _class = made
    return _class


class Receiver:
    """Receives GURL events and the end of the launch; what it is given runs on the main thread."""

    def __init__(self, on_link: Callable[[str], None], on_launched: Callable[[], None] = lambda: None) -> None:
        self.on_link = on_link
        self.on_launched = on_launched
        found = runtime()
        self.pointer = found.send(ctypes.c_void_p, found.send(ctypes.c_void_p, _handler_class(found), "alloc"), "init")
        _receivers[self.pointer] = self

    def call(self, work: Callable, *args) -> None:
        """An error must not end the event loop, and its message could name the link: only its kind goes in the log."""
        try:
            work(*args)
        except Exception as error:  # noqa: BLE001 (the app keeps running)
            log.warning("Link vom System nicht verarbeitet (%s)", type(error).__name__)

    def _manager(self) -> int:
        found = runtime()
        return found.send(ctypes.c_void_p, found.cls("NSAppleEventManager"), "sharedAppleEventManager")

    def listen(self) -> None:
        found = runtime()
        found.send(None, self._manager(), "setEventHandler:andSelector:forEventClass:andEventID:",
                   (ctypes.c_void_p, self.pointer), (ctypes.c_void_p, found.sel(LINK_SELECTOR)),
                   (ctypes.c_uint32, INTERNET_EVENT), (ctypes.c_uint32, GET_URL))

    def forget(self) -> None:
        runtime().send(None, self._manager(), "removeEventHandlerForEventClass:andEventID:",
                       (ctypes.c_uint32, INTERNET_EVENT), (ctypes.c_uint32, GET_URL))
        _receivers.pop(self.pointer, None)


def run(work: Callable[[], None], on_link: Callable[[str], None], on_launched: Callable[[], None]) -> None:
    """The event loop on the main thread, `work` (the server, then its cleanup) in a thread; the app ends with it."""
    found = runtime()
    receiver = Receiver(on_link, on_launched)
    application = found.send(ctypes.c_void_p, found.cls("NSApplication"), "sharedApplication")
    found.send(None, application, "setDelegate:", (ctypes.c_void_p, receiver.pointer))

    def serve() -> None:
        try:
            work()
        finally:
            # terminate: ends the process from the main thread; the work has cleaned up and the log is written
            found.send(None, application, "performSelectorOnMainThread:withObject:waitUntilDone:",
                       (ctypes.c_void_p, found.sel("terminate:")), (ctypes.c_void_p, None), (ctypes.c_bool, False))

    threading.Thread(target=serve, name="server", daemon=True).start()
    found.send(None, application, "run")
