// The shared layout helpers hand a test's script a page whose fonts are all in (#591): the fonts load from disk in real
// time while Chrome's virtual clock runs ahead, so a face that swapped in after a scroll moved the page (#587).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const pageLayout = require("./page_layout.cjs");
const listPage = require("./list_page.cjs");

// The first thing a test's script sees: every face of the page's styles with its status
const FACES = `report([...document.fonts].map((face) => \`\${face.family} \${face.weight} \${face.style}: \${face.status}\`));`;
// stil.css declares DM Sans 400, 400 italic, 500 and 700
const FACES_IN_STYLES = 4;

const assertAllLoaded = (faces) => {
  assert.ok(faces.length >= FACES_IN_STYLES, `the page has its faces: ${faces.join(", ")}`);
  for (const face of faces) assert.match(face, /: loaded$/);
};

test("page_layout runs the test's script once every face is loaded, wide and narrow", { skip: pageLayout.SKIP }, () => {
  for (const width of [1280, 380]) assertAllLoaded(pageLayout.measure("treffer.html", width, FACES));
});

test("list_page runs the test's script once every face is loaded, wide, narrow and in frames", { skip: listPage.SKIP }, () => {
  const setup = { page: "bewerbungen.html", language: "de", answers: {}, script: FACES };
  assertAllLoaded(listPage.measure({ ...setup, width: 1280 }));
  assertAllLoaded(listPage.measure({ ...setup, width: 380 }));
  for (const faces of listPage.measureWidths({ ...setup, widths: [380, 1280] })) assertAllLoaded(faces);
});
