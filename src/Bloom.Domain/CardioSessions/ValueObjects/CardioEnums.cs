namespace Bloom.Domain.CardioSessions.ValueObjects;

public enum CardioSport { Run, Ride, Swim }

public enum StepKind { WarmUp, Work, Recovery, CoolDown }

/// <summary>A step ends by distance (metres) or by time (seconds).</summary>
public enum StepEnd { Distance, Time }

/// <summary>Pace is seconds per km (seconds per 100 m for a swim); a zone is 1 to 5 of the user's own heart-rate zones.</summary>
public enum TargetKind { None, Pace, HeartRateZone }
