using System.Net;
using Bloom.Application.Contracts.Ports;

namespace Bloom.Application.Emailing;

/// <summary>
/// A tiny email template: a subject, an HTML body and a text body with <c>{{name}}</c> placeholders.
/// Values are HTML-encoded in the HTML body and left as is in the subject and the text body.
/// A placeholder without a value renders empty, so a typo in a template never throws at send time.
/// </summary>
public sealed class EmailTemplate(string subject, string html, string text)
{
    public EmailMessage Render(string to, IReadOnlyDictionary<string, string> values, string? toName = null) =>
        new(to, Fill(subject, values, encode: false), Fill(html, values, encode: true), Fill(text, values, encode: false), toName);

    private static string Fill(string template, IReadOnlyDictionary<string, string> values, bool encode)
    {
        var result = new System.Text.StringBuilder(template.Length);
        var i = 0;
        while (i < template.Length)
        {
            var open = template.IndexOf("{{", i, StringComparison.Ordinal);
            var close = open < 0 ? -1 : template.IndexOf("}}", open + 2, StringComparison.Ordinal);
            if (open < 0 || close < 0)
            {
                result.Append(template, i, template.Length - i);
                break;
            }

            result.Append(template, i, open - i);
            var key = template.AsSpan(open + 2, close - open - 2).Trim().ToString();
            if (!values.TryGetValue(key, out var value)) value = string.Empty;
            // "Hi {{name}}," without a name is "Hi,".
            if (value.Length == 0 && key == "name" && result.Length > 0 && result[^1] == ' ') result.Length--;
            result.Append(encode ? WebUtility.HtmlEncode(value) : value);
            i = close + 2;
        }

        return result.ToString();
    }
}
