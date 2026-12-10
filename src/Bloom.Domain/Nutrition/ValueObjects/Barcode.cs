using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// A product's barcode. EAN-8, UPC-A, EAN-13 and GTIN-14 have a check digit, which is verified, and are kept as GTIN-14
/// (left-padded with zeros), so the same product matches however it was scanned or typed. Shorter codes (6–7 digits,
/// a store's own) are kept as they are.
/// </summary>
public record Barcode : ValueObject
{
    public const int GtinLength = 14;

    public string Code { get; init; } = string.Empty;

    private Barcode() { }

    /// <summary>Digits only, 6 to 14, with a valid check digit when it has one (8, 12, 13 or 14 digits).</summary>
    public static bool TryCreate(string? digits, out Barcode barcode)
    {
        barcode = new Barcode();
        var code = digits?.Trim();
        if (code is not { Length: >= 6 and <= GtinLength } || !code.All(char.IsAsciiDigit)) return false;
        if (code.Length is 6 or 7) { barcode = new Barcode { Code = code }; return true; }
        if (code.Length is 9 or 10 or 11 || !CheckDigitValid(code)) return false;
        barcode = new Barcode { Code = code.PadLeft(GtinLength, '0') };
        return true;
    }

    public static Barcode Create(string digits) =>
        TryCreate(digits, out var barcode) ? barcode : throw new ArgumentException($"'{digits}' isn't a valid barcode.");

    /// <summary>As printed on the pack: EAN-13 (or EAN-8) without the padding, GTIN-14 when it has a packaging digit.</summary>
    public string Display => Code.Length < GtinLength ? Code
        : Code.StartsWith("000000", StringComparison.Ordinal) ? Code[6..]
        : Code[0] == '0' ? Code[1..]
        : Code;

    /// <summary>GS1: from the right, the digits before the check digit weigh 3, 1, 3, …; the total rounds up to ten.</summary>
    private static bool CheckDigitValid(string code)
    {
        var sum = 0;
        for (var i = code.Length - 2; i >= 0; i--)
            sum += (code[i] - '0') * ((code.Length - 2 - i) % 2 == 0 ? 3 : 1);
        return (10 - sum % 10) % 10 == code[^1] - '0';
    }
}
