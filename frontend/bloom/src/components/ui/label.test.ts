import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Text in a button is centred on its capitals by the label rule in fonts.css, and CSS can't reach text that sits loose
 * in a flex box. So a button's text has an element of its own: the kit's Button and Chip, or <span className="ui-label">.
 */
const sources = import.meta.glob(["../../**/*.tsx", "!../../**/*.test.tsx", "!../../features/dev/**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

function loose(file: string, code: string): string[] {
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: string[] = [];
    const isText = (e: ts.Expression): boolean => ts.isConditionalExpression(e) ? isText(e.whenTrue) || isText(e.whenFalse)
        : ts.isParenthesizedExpression(e) ? isText(e.expression)
        : ts.isCallExpression(e) && /^tn?$/.test(e.expression.getText());
    const visit = (node: ts.Node) => {
        if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "button")
            for (const c of node.children)
                if (ts.isJsxText(c) ? /[A-Za-z]/.test(c.text) : ts.isJsxExpression(c) && c.expression && isText(c.expression))
                    found.push(`${file.replace("../../", "")}:${source.getLineAndCharacterOfPosition(c.getStart()).line + 1} ${c.getText().trim()}`);
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

describe("button labels", () => {
    it("finds text that sits loose in a button", () => {
        expect(loose("a.tsx", `<button><X />{t("Clear")}</button>`)).toHaveLength(1);
        expect(loose("a.tsx", `<button>{on ? t("Hide") : t("Show")}</button>`)).toHaveLength(1);
        expect(loose("a.tsx", `<button><X /><span className="ui-label">{t("Clear")}</span></button>`)).toHaveLength(0);
    });

    it("every button's text has its own element", () => {
        expect(Object.entries(sources).flatMap(([file, code]) => loose(file, code))).toEqual([]);
    });
});
