using System.Buffers.Binary;

namespace Bloom.Application.Routes;

/// <summary>
/// Reads the messages of a FIT file, the binary format of bike computers and sports watches. Bloom's own small reader: Garmin's
/// library may not be passed on in a public repository. It knows the container only; <see cref="FitTrack"/> says what the messages mean.
/// <list type="bullet">
/// <item>A definition message lays out the fields of the data messages after it, per local number (0-15).</item>
/// <item>Fields that apps add themselves (developer fields) are skipped.</item>
/// <item>Every read stays inside the file: one that says it is longer than it is, or whose checksum is off, is refused.</item>
/// </list>
/// </summary>
public static class FitReader
{
    private const int CrcBytes = 2;
    private const byte TimestampField = 253;

    public static bool IsFit(ReadOnlySpan<byte> file) => file.Length >= 12 && file.Slice(8, 4).SequenceEqual(".FIT"u8);

    public static IEnumerable<FitMessage> Messages(byte[] file)
    {
        if (!IsFit(file)) throw new InvalidTrackException("The file isn't a FIT file.");
        var header = file[0];
        var size = BinaryPrimitives.ReadUInt32LittleEndian(file.AsSpan(4));
        var end = header + (long)size;
        if (header < 12 || end + CrcBytes > file.Length) throw Damaged();
        if (Crc(file.AsSpan(0, (int)end)) != BinaryPrimitives.ReadUInt16LittleEndian(file.AsSpan((int)end))) throw Damaged();
        return Walk(file, header, (int)end);
    }

    private static IEnumerable<FitMessage> Walk(byte[] file, int at, int end)
    {
        var layouts = new Layout?[16];
        uint? clock = null;
        while (at < end)
        {
            var head = file[at++];
            var compressed = (head & 0x80) != 0;
            if (!compressed && (head & 0x40) != 0)
            {
                layouts[head & 0x0F] = Define(file, ref at, end, developer: (head & 0x20) != 0);
                continue;
            }

            var layout = layouts[compressed ? (head >> 5) & 0x03 : head & 0x0F] ?? throw Damaged();
            if (at + layout.Size > end) throw Damaged();
            var message = new FitMessage(file, at, layout, null);
            if (compressed)
            {
                // Five bits of seconds on top of the last full time.
                if (clock is { } last) clock = last + (((head & 0x1Fu) - last) & 0x1F);
            }
            else if (message.Number(TimestampField) is { } full) clock = (uint)full;
            yield return message with { Clock = clock };
            at += layout.Size;
        }
    }

    private static Layout Define(byte[] file, ref int at, int end, bool developer)
    {
        if (at + 5 > end) throw Damaged();
        var bigEndian = file[at + 1] == 1;
        var kind = bigEndian ? BinaryPrimitives.ReadUInt16BigEndian(file.AsSpan(at + 2)) : BinaryPrimitives.ReadUInt16LittleEndian(file.AsSpan(at + 2));
        int count = file[at + 4];
        at += 5;
        if (at + count * 3 > end) throw Damaged();
        var fields = new Dictionary<byte, Field>(count);
        var size = 0;
        for (var i = 0; i < count; i++, at += 3)
        {
            fields[file[at]] = new Field(size, file[at + 1], file[at + 2]);
            size += file[at + 1];
        }
        if (developer)
        {
            if (at >= end) throw Damaged();
            int own = file[at++];
            if (at + own * 3 > end) throw Damaged();
            for (var i = 0; i < own; i++, at += 3) size += file[at + 1];
        }
        return new Layout(kind, bigEndian, fields, size);
    }

    private static InvalidTrackException Damaged() => new("The file is damaged.");

    private static readonly ushort[] CrcTable =
        [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];

    public static ushort Crc(ReadOnlySpan<byte> bytes)
    {
        ushort crc = 0;
        foreach (var b in bytes)
        {
            crc = (ushort)((crc >> 4) ^ CrcTable[(crc ^ b) & 0x0F]);
            crc = (ushort)((crc >> 4) ^ CrcTable[(crc ^ (b >> 4)) & 0x0F]);
        }
        return crc;
    }

    /// <param name="Offset">Bytes from the start of the message.</param>
    internal readonly record struct Field(int Offset, byte Size, byte Type);

    internal sealed record Layout(ushort Kind, bool BigEndian, IReadOnlyDictionary<byte, Field> Fields, int Size);
}

/// <summary>One data message: its fields are read from the file when asked for.</summary>
public readonly record struct FitMessage
{
    private readonly byte[] _file;
    private readonly int _at;
    private readonly FitReader.Layout _layout;

    internal FitMessage(byte[] file, int at, FitReader.Layout layout, uint? clock)
    {
        _file = file;
        _at = at;
        _layout = layout;
        Clock = clock;
    }

    /// <summary>What it is about (the format's global message number).</summary>
    public ushort Kind => _layout.Kind;

    /// <summary>Seconds on the device's clock (<see cref="FitTrack.Epoch"/>) as of this message; null before the first time in the file.</summary>
    public uint? Clock { get; init; }

    /// <summary>A field's raw number, the first of a list; null when it isn't there, is text, or holds its type's "no value".</summary>
    public double? Number(byte field)
    {
        if (!_layout.Fields.TryGetValue(field, out var f)) return null;
        var bytes = _file.AsSpan(_at + f.Offset, f.Size);
        var big = _layout.BigEndian;
        // The low five bits are the type; the high bit only says that it is longer than a byte.
        switch (f.Type & 0x1F)
        {
            case 0x00 or 0x02 or 0x0D when bytes.Length >= 1: return bytes[0] == 0xFF ? null : bytes[0];
            case 0x0A when bytes.Length >= 1: return bytes[0] == 0 ? null : bytes[0];
            case 0x01 when bytes.Length >= 1: return bytes[0] == 0x7F ? null : (sbyte)bytes[0];
            case 0x03 when bytes.Length >= 2: return Int(big ? BinaryPrimitives.ReadInt16BigEndian(bytes) : BinaryPrimitives.ReadInt16LittleEndian(bytes), short.MaxValue);
            case 0x04 when bytes.Length >= 2: return Int(big ? BinaryPrimitives.ReadUInt16BigEndian(bytes) : BinaryPrimitives.ReadUInt16LittleEndian(bytes), ushort.MaxValue);
            case 0x0B when bytes.Length >= 2: return Int(big ? BinaryPrimitives.ReadUInt16BigEndian(bytes) : BinaryPrimitives.ReadUInt16LittleEndian(bytes), 0);
            case 0x05 when bytes.Length >= 4: return Int(big ? BinaryPrimitives.ReadInt32BigEndian(bytes) : BinaryPrimitives.ReadInt32LittleEndian(bytes), int.MaxValue);
            case 0x06 when bytes.Length >= 4: return Int(big ? BinaryPrimitives.ReadUInt32BigEndian(bytes) : BinaryPrimitives.ReadUInt32LittleEndian(bytes), uint.MaxValue);
            case 0x0C when bytes.Length >= 4: return Int(big ? BinaryPrimitives.ReadUInt32BigEndian(bytes) : BinaryPrimitives.ReadUInt32LittleEndian(bytes), 0);
            case 0x08 when bytes.Length >= 4: return Finite(big ? BinaryPrimitives.ReadSingleBigEndian(bytes) : BinaryPrimitives.ReadSingleLittleEndian(bytes));
            case 0x09 when bytes.Length >= 8: return Finite(big ? BinaryPrimitives.ReadDoubleBigEndian(bytes) : BinaryPrimitives.ReadDoubleLittleEndian(bytes));
            default: return null;
        }
    }

    private static double? Int(long value, long none) => value == none ? null : value;
    private static double? Finite(double value) => double.IsFinite(value) ? value : null;
}
