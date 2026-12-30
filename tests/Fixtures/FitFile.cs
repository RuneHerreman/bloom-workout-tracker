using System.Buffers.Binary;
using Bloom.Application.Routes;

namespace TestFixtures;

/// <summary>Writes small FIT files for tests, so no recording of a real person is needed. Shared by the unit and integration tests.</summary>
public sealed class FitFile
{
    public static readonly DateTime Start = new(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc);
    public const byte U8 = 0x02, U16 = 0x84, S32 = 0x85, U32 = 0x86, Enum = 0x00;

    private readonly List<byte> _body = [];

    public static uint Seconds(DateTime at) => (uint)(at - FitTrack.Epoch).TotalSeconds;
    public static int Semicircles(double degrees) => (int)Math.Round(degrees / 180 * 2147483648.0);

    public FitFile Raw(params byte[] bytes)
    {
        _body.AddRange(bytes);
        return this;
    }

    /// <summary>One message with its own definition. A null value is written as its type's "no value".</summary>
    public FitFile Message(ushort kind, params (byte Field, byte Type, double? Value)[] fields) => Message(kind, false, fields);

    public FitFile Message(ushort kind, bool bigEndian, params (byte Field, byte Type, double? Value)[] fields)
    {
        Define(0, kind, bigEndian, [.. fields.Select(f => (f.Field, f.Type))]);
        return Data(0, bigEndian, [.. fields.Select(f => (f.Type, f.Value))]);
    }

    public FitFile Define(byte local, ushort kind, bool bigEndian, params (byte Field, byte Type)[] fields)
    {
        _body.Add((byte)(0x40 | local));
        _body.Add(0);
        _body.Add((byte)(bigEndian ? 1 : 0));
        _body.AddRange(Bytes(U16, kind, bigEndian));
        _body.Add((byte)fields.Length);
        foreach (var (field, type) in fields) _body.AddRange([field, Size(type), type]);
        return this;
    }

    public FitFile Data(byte head, bool bigEndian, params (byte Type, double? Value)[] values)
    {
        _body.Add(head);
        foreach (var (type, value) in values) _body.AddRange(Bytes(type, value, bigEndian));
        return this;
    }

    public FitFile FileId(byte type = 4) => Message(0, (0, Enum, type));
    public FitFile Session(byte sport, double? poolM = null) => Message(18, (5, Enum, sport), (44, U16, poolM * 100));

    /// <summary>A point, <paramref name="second"/> seconds after <see cref="Start"/>.</summary>
    public FitFile Record(int second, double? lat = null, double? lon = null, double? distanceM = null, double? hr = null, double? cadence = null, double? watts = null, double? eleM = null) =>
        Message(20, (253, U32, Seconds(Start) + second), (0, S32, lat is { } la ? Semicircles(la) : null), (1, S32, lon is { } lo ? Semicircles(lo) : null),
            (5, U32, distanceM * 100), (3, U8, hr), (4, U8, cadence), (7, U16, watts), (2, U16, (eleM + 500) * 5));

    public byte[] Build(bool shortHeader = false)
    {
        var header = new byte[shortHeader ? 12 : 14];
        header[0] = (byte)header.Length;
        header[1] = 0x20;
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(4), (uint)_body.Count);
        ".FIT"u8.CopyTo(header.AsSpan(8));
        byte[] file = [.. header, .. _body, 0, 0];
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(file.Length - 2), FitReader.Crc(file.AsSpan(0, file.Length - 2)));
        return file;
    }

    /// <summary>A 20 minute outdoor ride north at 5 m/s with every sensor.</summary>
    public static byte[] Ride(DateTime? start = null)
    {
        var shift = (int)((start ?? Start) - Start).TotalSeconds;
        var fit = new FitFile().FileId().Session(2);
        for (var i = 0; i <= 1200; i++)
            fit.Record(shift + i, 50 + i * 5 / 111_195.0, 4, i * 5, 120 + i / 60, 85, 200, 20);
        return fit.Build();
    }

    private static byte Size(byte type) => (byte)(type is U16 ? 2 : type is S32 or U32 ? 4 : 1);

    private static byte[] Bytes(byte type, double? value, bool bigEndian)
    {
        var bytes = new byte[Size(type)];
        switch (type)
        {
            case U16: BinaryPrimitives.WriteUInt16LittleEndian(bytes, (ushort)(value ?? ushort.MaxValue)); break;
            case U32: BinaryPrimitives.WriteUInt32LittleEndian(bytes, (uint)(value ?? uint.MaxValue)); break;
            case S32: BinaryPrimitives.WriteInt32LittleEndian(bytes, (int)(value ?? int.MaxValue)); break;
            default: bytes[0] = (byte)(value ?? 0xFF); break;
        }
        if (bigEndian) Array.Reverse(bytes);
        return bytes;
    }
}
