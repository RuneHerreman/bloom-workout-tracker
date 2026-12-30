using Bloom.Application.Emailing;

namespace UnitTests.Application.Emailing;

public sealed class EmailTemplateTests
{
    private static readonly EmailTemplate Template = new("Hi {{ name }}", "<p>{{name}} did {{count}}</p>", "{{name}} did {{count}} {{missing}}!");

    [Fact]
    public void Fills_subject_html_and_text()
    {
        var message = Template.Render("a@b.co", new Dictionary<string, string> { ["name"] = "Alice", ["count"] = "3" });

        Assert.Equal("Hi Alice", message.Subject);
        Assert.Equal("<p>Alice did 3</p>", message.HtmlBody);
        Assert.Equal("Alice did 3 !", message.TextBody);
        Assert.Equal("a@b.co", message.To);
    }

    [Fact]
    public void Html_encodes_values_in_the_html_body_only()
    {
        var message = Template.Render("a@b.co", new Dictionary<string, string> { ["name"] = "<b>A&B</b>", ["count"] = "1" });

        Assert.Equal("<p>&lt;b&gt;A&amp;B&lt;/b&gt; did 1</p>", message.HtmlBody);
        Assert.Equal("<b>A&B</b> did 1 !", message.TextBody);
    }

    [Fact]
    public void Without_a_name_the_greeting_has_no_gap()
    {
        var message = new EmailTemplate("s", "<p>Hi {{name}},</p>", "Hi {{name}},").Render("a@b.co", new Dictionary<string, string> { ["name"] = "" });

        Assert.Equal("<p>Hi,</p>", message.HtmlBody);
        Assert.Equal("Hi,", message.TextBody);
    }

    [Fact]
    public void An_unclosed_placeholder_is_left_as_text()
    {
        var message = new EmailTemplate("s", "x {{oops", "y").Render("a@b.co", new Dictionary<string, string>());

        Assert.Equal("x {{oops", message.HtmlBody);
    }
}
