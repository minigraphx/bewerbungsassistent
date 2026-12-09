"""Remove what the app put on this computer outside the data folder (#359); the data folder is never touched.

What goes, under the new and the old name (MIN-395): the app folder (settings, address of the running app, log,
pairings, extension, host launcher), the AI access and own key in the keychain, the entry in Claude Desktop and the
backup the app made of its settings, the browsers' connection to the extension (Native Messaging), on Windows the
link's key and on Linux the menu entry, its icon and the link in the MIME lists. Update downloads stay out: they lie
in the system's temporary folder or are discarded after the update.

Each part says by a code whether it removed something or failed; one failing part never stops the others. The app
folder goes last, and on Windows only once the log is closed. The caller words the codes (no UI text here).
"""
import dataclasses
import logging
import os
import pathlib
import shutil
import sys
from typing import Callable

import claude_setup
import linux_desktop
import native_messaging
import rename_migration
import settings
import urlscheme

log = logging.getLogger(__name__)

APP_FOLDER = "app-ordner"
KEYCHAIN = "schluesselbund"
KEYCHAIN_LOCKED = "schluesselbund-gesperrt"  # the keychain said it is locked; the page then says to unlock it
CLAUDE_DESKTOP = "claude-desktop"
BROWSERS = "browser"
LINK = "link"
MENU_ENTRY = "menueeintrag"
SWITCH = "--entfernen"  # installer.iss calls it from [UninstallRun]
OLD_SCHEME = rename_migration.OLD_APP_NAME.lower()  # the link up to version 0.2.10, as installer.iss names it


# The kinds of install; the page words its last step by them, and the classic Windows install has no card
STORE = "store"
WINDOWS_INSTALLER = "windows-installer"
MACOS = "macos"
APPIMAGE = "appimage"
LINUX = "linux"  # started from source, without an AppImage file to delete


def kind(platform: str, environ: dict, packaged: bool) -> str:
    if platform == "win32":
        return STORE if packaged else WINDOWS_INSTALLER
    if platform == "darwin":
        return MACOS
    return APPIMAGE if environ.get("APPIMAGE") else LINUX


@dataclasses.dataclass(frozen=True)
class Place:
    platform: str
    home: pathlib.Path
    environ: dict
    app_dir: pathlib.Path

    @classmethod
    def here(cls) -> "Place":
        environ = dict(os.environ)
        return cls(platform=sys.platform, home=pathlib.Path.home(), environ=environ, app_dir=settings.app_dir())


@dataclasses.dataclass(frozen=True)
class Tools:
    keychain: object | None  # the keyring library, or None without one
    delete_registry_tree: Callable[[str], bool] | None = None  # Windows only

    @classmethod
    def real(cls) -> "Tools":
        from ai import connection
        return cls(keychain=connection._keyring(), delete_registry_tree=_delete_registry_tree if sys.platform == "win32" else None)


@dataclasses.dataclass(frozen=True)
class Report:
    removed: tuple[str, ...]
    failed: tuple[str, ...]


def _claude_desktop(place: Place, tools: Tools) -> bool:
    config = claude_setup.desktop_config(place.platform, place.environ, place.home)
    entered = claude_setup.is_entered(config)
    if entered:
        claude_setup.remove_from_desktop(config)
    backup = config.with_name(config.name + claude_setup.BACKUP_SUFFIX)
    had_backup = backup.is_file()
    backup.unlink(missing_ok=True)
    return entered or had_backup


def _keychain(place: Place, tools: Tools) -> bool:
    from ai import connection
    if tools.keychain is None:
        return False
    found = [(service, account) for service in (connection.KEYRING_SERVICE, connection.OLD_KEYRING_SERVICE)
             for account in (connection.KEYRING_ACCOUNT, connection.OWN_KEY_ACCOUNT)
             if tools.keychain.get_password(service, account) is not None]
    for service, account in found:
        tools.keychain.delete_password(service, account)
    return bool(found)


@dataclasses.dataclass(frozen=True)
class Present:
    """What the confirmation names, read without changing anything."""
    invitation: bool
    own_key: bool
    claude_desktop: bool
    keychain_unreadable: bool = False  # locked or refused: the dialog warns about the access in general


def _stored(tools: Tools) -> tuple[bool, bool]:
    """(invitation, own key) in the keychain, under the new or the old service; a keychain that cannot be read raises."""
    from ai import connection
    found = {account: any(tools.keychain.get_password(service, account) is not None
                          for service in (connection.KEYRING_SERVICE, connection.OLD_KEYRING_SERVICE))
             for account in (connection.KEYRING_ACCOUNT, connection.OWN_KEY_ACCOUNT)}
    return found[connection.KEYRING_ACCOUNT], found[connection.OWN_KEY_ACCOUNT]


def present(place: Place, tools: Tools) -> Present:
    config = claude_setup.desktop_config(place.platform, place.environ, place.home)
    backup = config.with_name(config.name + claude_setup.BACKUP_SUFFIX)
    claude = claude_setup.is_entered(config) or backup.is_file()
    if tools.keychain is None:
        return Present(invitation=False, own_key=False, claude_desktop=claude)
    try:
        invitation, own_key = _stored(tools)
    except Exception as error:  # noqa: BLE001  (a locked keychain or a refused unlock)
        log.warning("Entfernen: Schlüsselbund nicht gelesen (%s)", error)
        return Present(invitation=False, own_key=False, claude_desktop=claude, keychain_unreadable=True)
    return Present(invitation=invitation, own_key=own_key, claude_desktop=claude)


def _browsers(place: Place, tools: Tools) -> bool:
    return native_messaging.unregister(place.platform, place.home, _registry(place, tools))


def _link(place: Place, tools: Tools) -> bool:
    if place.platform == "win32":
        delete = _registry(place, tools)
        return any([delete(rf"Software\Classes\{scheme}") for scheme in (urlscheme.SCHEME, OLD_SCHEME)])
    if place.platform.startswith("linux"):
        return linux_desktop.release_scheme(place.environ, place.home)
    return False  # macOS: the app bundle declares the link and takes it along


def _menu_entry(place: Place, tools: Tools) -> bool:
    return place.platform.startswith("linux") and linux_desktop.remove_entry(place.environ, place.home)


def _registry(place: Place, tools: Tools) -> Callable[[str], bool]:
    if place.platform == "win32" and tools.delete_registry_tree is None:
        raise OSError("no registry")
    return tools.delete_registry_tree or (lambda key: False)


def _within(path: pathlib.Path, folder: pathlib.Path) -> bool:
    return path == folder or folder in path.parents


def _remove_except(folder: pathlib.Path, keep: tuple[pathlib.Path, ...]) -> bool:
    """Everything in `folder` but the folders in `keep` and what leads to them; True if anything went."""
    removed = False
    for child in folder.iterdir():
        if child in keep:
            continue
        if any(_within(k, child) for k in keep) and child.is_dir() and not child.is_symlink():
            removed = _remove_except(child, keep) or removed
            continue
        shutil.rmtree(child) if child.is_dir() and not child.is_symlink() else child.unlink()
        removed = True
    return removed


def _app_folder(place: Place, tools: Tools) -> bool:
    old = place.app_dir.with_name(OLD_SCHEME if place.app_dir.name.islower() else rename_migration.OLD_APP_NAME)
    folders = [f.resolve() for f in (place.app_dir, old) if f.is_dir()]
    # Either settings may name a data folder anywhere, even inside the other app folder
    data = tuple(d.resolve() for d in (settings.chosen_data_dir(settings.Paths(f)) for f in folders) if d is not None)
    removed = False
    for folder in folders:
        if any(_within(folder, d) for d in data):
            continue  # the data folder is the app folder or holds it: nothing here may go
        keep = tuple(d for d in data if _within(d, folder))
        if keep:
            removed = _remove_except(folder, keep) or removed
            continue
        shutil.rmtree(folder)
        removed = True
    return removed


# The app folder last: the log in it records the other parts until then
PARTS: tuple[tuple[str, Callable[[Place, Tools], bool]], ...] = (
    (CLAUDE_DESKTOP, _claude_desktop), (KEYCHAIN, _keychain), (BROWSERS, _browsers), (LINK, _link),
    (MENU_ENTRY, _menu_entry), (APP_FOLDER, _app_folder))


def _locked(error: Exception) -> bool:
    """keyring says so with KeyringLocked (macOS when access is denied); the library is optional, so by name."""
    return any(kind.__name__ == "KeyringLocked" for kind in type(error).__mro__)


def remove_all(place: Place, tools: Tools) -> Report:
    """Remove every part; what was there and went, and what could not go, by code."""
    removed: list[str] = []
    failed: list[str] = []
    for code, part in PARTS:
        try:
            if part(place, tools):
                removed.append(code)
        except Exception as error:  # noqa: BLE001  (a locked keychain or an open file must not stop the other parts)
            log.warning("Entfernen: %s nicht entfernt (%s)", code, error)
            failed.append(KEYCHAIN_LOCKED if code == KEYCHAIN and _locked(error) else code)
    return Report(removed=tuple(removed), failed=tuple(failed))


def invoked(argv: list[str]) -> bool:
    return SWITCH in argv


def stop_running(app_dir: pathlib.Path) -> None:
    """A running app keeps its log open and would write its files again: ask it to quit first."""
    rename_migration.stop_old_app(app_dir)


def run_switch() -> int:
    """The uninstaller's call: no window and no log file in the folder that is about to go; 1 if a part stayed."""
    place = Place.here()
    stop_running(place.app_dir)
    report = remove_all(place, Tools.real())
    return 1 if report.failed else 0


def _delete_registry_tree(key: str) -> bool:
    """Delete an HKCU key with everything below it; False if there was none."""
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key, 0, winreg.KEY_READ) as handle:
            children = []
            while True:
                try:
                    children.append(winreg.EnumKey(handle, len(children)))
                except OSError:
                    break
    except FileNotFoundError:
        return False
    for child in children:
        _delete_registry_tree(rf"{key}\{child}")
    winreg.DeleteKey(winreg.HKEY_CURRENT_USER, key)
    return True
