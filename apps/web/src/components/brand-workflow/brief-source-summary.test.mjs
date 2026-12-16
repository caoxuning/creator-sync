import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";

const path = new URL("./brief-source-summary.tsx", import.meta.url);
const require = createRequire(import.meta.url);
function summary(props) {
  assert.ok(existsSync(path), "BriefSourceSummary is not implemented");
  const js = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", js)(
    (name) => (name.endsWith(".css") ? {} : require(name)),
    module,
    module.exports,
  );
  return renderToStaticMarkup(module.exports.BriefSourceSummary(props));
}

test("optional and legacy snapshots render an explicit empty state without crashing", () => {
  for (const snapshot of [
    undefined,
    null,
    {},
    [],
    "invalid",
    { brand: [], media: [null, "bad"] },
  ]) {
    assert.match(summary({ snapshot }), /未记录关联资料/);
  }
});

test("server snapshot renders revisions, SKU parameters and selected images, not live catalog data", () => {
  const html = summary({
    title: "合作范围资料",
    snapshot: {
      brand: { id: "b", name: "快照品牌", version: 3, guidelines: "保留原色" },
      product: {
        id: "p",
        name: "快照商品",
        version: 7,
        description: "快照说明",
      },
      sku: {
        id: "s",
        name: "绿色",
        code: "GREEN",
        version: 2,
        parameters: [{ key: "续航", value: "12", unit: "小时" }],
      },
      media: [
        {
          id: "m",
          filename: "选定.png",
          content_url: "/api/v1/media/m/content",
          width: 32,
          height: 24,
        },
      ],
    },
  });
  for (const text of [
    "合作范围资料",
    "快照品牌",
    "修订 3",
    "快照商品",
    "修订 7",
    "GREEN",
    "修订 2",
    "续航",
    "12",
    "小时",
    "选定.png",
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /src="\/api\/v1\/media\/m\/content"/);
});

test("malformed nested data and unsafe image URLs cannot crash or create active content", () => {
  const html = summary({
    snapshot: {
      brand: { name: { bad: true }, version: [] },
      product: {},
      sku: { parameters: [null, { key: {}, value: [] }] },
      media: [
        null,
        { id: "x", filename: "危险", content_url: "javascript:alert(1)" },
      ],
    },
  });
  assert.doesNotMatch(html, /javascript:/);
});
