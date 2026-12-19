// The MCP Apps side of a widget (ext-apps, protocol 2026-01-26), inlined into each page when it is served (McpApps).
// It talks to the host over postMessage (JSON-RPC): ui/initialize, the tool's input and result, and tools/call back to
// Bloom through the host. It never calls the API itself.
const bloom = (() => {
    let next = 0;
    const pending = new Map();
    const handlers = { input: null, result: null };
    const post = message => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");

    const request = (method, params) => new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject });
        post({ id, method, params });
    });

    const applyContext = context => {
        if (context && (context.theme === "dark" || context.theme === "light")) document.documentElement.dataset.theme = context.theme;
    };

    window.addEventListener("message", event => {
        if (event.source !== window.parent) return;
        const message = event.data;
        if (!message || message.jsonrpc !== "2.0") return;
        if (message.method === undefined && message.id !== undefined) {
            const waiting = pending.get(message.id);
            if (!waiting) return;
            pending.delete(message.id);
            if (message.error) waiting.reject(new Error(message.error.message || "The host refused."));
            else waiting.resolve(message.result);
            return;
        }
        switch (message.method) {
            case "ui/notifications/tool-input": handlers.input?.(message.params?.arguments ?? {}); break;
            case "ui/notifications/tool-result": handlers.result?.(message.params ?? {}); break;
            case "ui/notifications/host-context-changed": applyContext(message.params); break;
            case "ui/resource-teardown": post({ id: message.id, result: {} }); break;
            default:
                if (message.id !== undefined) post({ id: message.id, error: { code: -32601, message: "Method not found" } });
        }
    });

    const textOf = result => (result?.content ?? []).filter(c => c.type === "text").map(c => c.text).join("\n");

    /** What the tool answered: its structured content, else the JSON in its text. Throws with the text when it failed. */
    const data = result => {
        if (result?.isError) throw new Error(textOf(result) || "That didn't work.");
        if (result?.structuredContent) return result.structuredContent;
        const text = textOf(result);
        try { return JSON.parse(text); } catch { throw new Error(text || "Nothing came back."); }
    };

    let sent = "";
    const reportSize = () => {
        const size = { width: Math.ceil(document.documentElement.scrollWidth), height: Math.ceil(document.documentElement.scrollHeight) };
        const key = size.width + "x" + size.height;
        if (key === sent) return;
        sent = key;
        post({ method: "ui/notifications/size-changed", params: size });
    };

    return {
        onInput: handler => { handlers.input = handler; },
        onResult: handler => { handlers.result = handler; },
        data,
        /** Calls one of Bloom's tools through the host and returns what it answered. */
        callTool: async (name, args) => data(await request("tools/call", { name, arguments: args })),
        start: async name => {
            if (window.parent === window) return;
            new ResizeObserver(reportSize).observe(document.body);
            try {
                const answer = await request("ui/initialize", {
                    protocolVersion: "2026-01-26",
                    appInfo: { name, version: "1" },
                    clientInfo: { name, version: "1" },
                    appCapabilities: {},
                    capabilities: {},
                });
                applyContext(answer?.hostContext);
            } finally {
                post({ method: "ui/notifications/initialized", params: {} });
            }
        },
    };
})();
