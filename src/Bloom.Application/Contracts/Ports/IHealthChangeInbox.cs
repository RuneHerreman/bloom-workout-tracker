namespace Bloom.Application.Contracts.Ports;

/// <summary>Hand-off between a source's webhook endpoint (which answers at once) and the processing that follows.</summary>
public interface IHealthChangeInbox
{
    void Enqueue(HealthChange change);
}
