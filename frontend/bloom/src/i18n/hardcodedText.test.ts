import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Text written straight into a screen never reaches `t()`, so it stays English in every language (#240). This reads
 * every component and reports words in JSX, in the attributes people see or hear, and in toasts.
 */
const sources = import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx", "!../features/dev/**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const SEEN_ATTRIBUTES = /^(aria-label|aria-description|aria-valuetext|alt|title|placeholder|label|hint|message|description|confirmLabel|emptyText)$/;

/** The same in every language: names, units, formats and examples of what to type or send. */
const SAME_EVERYWHERE = new Set<string>([
    "Bloom", "Strava", "intervals.icu", "Claude Code", "HRV", "km", "kg", "ml", "bpm", "kcal",
    // API and import docs: a standard, the values of a field and a column header, as written in a file.
    "ISO 8601:", "Strength, Cardio, Plyometric", "Duration (s)", ", Warm-up (", "), Drop set (", "), Failure (",
]);

function hardcoded(file: string, code: string): string[] {
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: string[] = [];
    const report = (node: ts.Node, text: string) => {
        const words = text.trim().replace(/\s+/g, " ");
        if (/[A-Za-z]{2,}/.test(words) && !SAME_EVERYWHERE.has(words))
            found.push(`${file.replace("../", "")}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${words}`);
    };

    /** The literals an expression can put on screen: itself, or either side of `?:`, `&&`, `||` and `??`. */
    const shown = (node: ts.Expression): void => {
        if (ts.isStringLiteralLike(node)) report(node, node.text);
        else if (ts.isTemplateExpression(node)) report(node, [node.head.text, ...node.templateSpans.map(span => span.literal.text)].join(" "));
        else if (ts.isParenthesizedExpression(node)) shown(node.expression);
        else if (ts.isConditionalExpression(node)) { shown(node.whenTrue); shown(node.whenFalse); }
        else if (ts.isBinaryExpression(node)) {
            const operator = node.operatorToken.kind;
            if (operator === ts.SyntaxKind.AmpersandAmpersandToken) shown(node.right);
            else if (operator === ts.SyntaxKind.BarBarToken || operator === ts.SyntaxKind.QuestionQuestionToken || operator === ts.SyntaxKind.PlusToken) { shown(node.left); shown(node.right); }
        }
    };

    const visit = (node: ts.Node) => {
        // Field names, commands and file types are typed as written.
        if (ts.isJsxElement(node) && /^(code|kbd|pre|style)$/.test(node.openingElement.tagName.getText())) return;
        if (ts.isJsxText(node)) report(node, node.text);
        else if (ts.isJsxAttribute(node) && SEEN_ATTRIBUTES.test(node.name.getText()) && node.initializer) {
            if (ts.isStringLiteral(node.initializer)) report(node, node.initializer.text);
            else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) shown(node.initializer.expression);
        } else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) shown(node.expression);
        else if (ts.isCallExpression(node) && /^(showToast|toast(\.\w+)?)$/.test(node.expression.getText()) && node.arguments[0]) shown(node.arguments[0]);
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

describe("screen text", () => {
    // Parses every component: a second alone, more than the default 5 beside a build (pre-push).
    it("goes through t()", { timeout: 30_000 }, () => {
        expect(Object.entries(sources).flatMap(([file, code]) => hardcoded(file, code))).toEqual([]);
    });

    it("is reported when it is written straight into a component", () => {
        const component = `const a = <p aria-label="Close menu">Nothing logged yet {busy ? "Saving now" : t("Save")}</p>;`;
        expect(hardcoded("Example.tsx", component)).toEqual(["Example.tsx:1 Close menu", "Example.tsx:1 Nothing logged yet", "Example.tsx:1 Saving now"]);
    });
});
