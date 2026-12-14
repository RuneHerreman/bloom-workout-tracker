namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// A FoodData Central download is one object holding one array (<c>{"SRLegacyFoods": [ … ]}</c>). This stream hands on
/// only that array, so <see cref="System.Text.Json.JsonSerializer.DeserializeAsyncEnumerable{TValue}(Stream, System.Text.Json.JsonSerializerOptions?, CancellationToken)"/>
/// can read the foods one by one instead of the whole 200 MB file at once: it skips up to the first <c>[</c> and drops the
/// object's closing <c>}</c> at the end.
/// </summary>
internal sealed class FdcArrayStream(Stream inner) : Stream
{
    // The last bytes read are held back until the end is known, so the closing brace can be dropped.
    private const int Tail = 64;
    private readonly byte[] chunk = new byte[81920];
    private byte[] held = [];
    private bool started;
    private bool ended;

    public override int Read(byte[] buffer, int offset, int count)
    {
        while (true)
        {
            if (held.Length > (ended ? 0 : Tail))
            {
                var give = Math.Min(count, held.Length - (ended ? 0 : Tail));
                Array.Copy(held, 0, buffer, offset, give);
                held = held[give..];
                return give;
            }
            if (ended) return 0;

            var read = inner.Read(chunk, 0, chunk.Length);
            if (read == 0)
            {
                ended = true;
                var end = held.Length;
                while (end > 0 && char.IsWhiteSpace((char)held[end - 1])) end--;
                if (end > 0 && held[end - 1] == (byte)'}') end--;
                held = held[..end];
                continue;
            }
            var span = chunk.AsSpan(0, read);
            if (!started)
            {
                var at = span.IndexOf((byte)'[');
                if (at < 0) continue;
                started = true;
                span = span[at..];
            }
            held = [.. held, .. span];
        }
    }

    public override bool CanRead => true;
    public override bool CanSeek => false;
    public override bool CanWrite => false;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing) inner.Dispose();
        base.Dispose(disposing);
    }
}
