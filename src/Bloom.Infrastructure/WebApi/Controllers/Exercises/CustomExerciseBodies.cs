using System.ComponentModel.DataAnnotations;

namespace Bloom.Infrastructure.WebApi.Controllers.Exercises;

public sealed record CustomExerciseBody(
    [Required]
    [MaxLength(100)]
    string Name,

    [Required]
    [MaxLength(2000)]
    string Description,

    [Required]
    [RegularExpression("^(Strength|Cardio|Plyometric)$", ErrorMessage = "Type must be Strength, Cardio, or Plyometric")]
    string Type,

    [Required]
    [MinLength(1, ErrorMessage = "At least one target muscle is required")]
    // Areas ("Back") or muscles in them ("Lats"); names outside the tree become their own area.
    List<string> TargetMuscles,

    /// <summary>The share of body weight a bodyweight exercise moves (1 = all of it); null for any other exercise.</summary>
    [Range(0.01, 1, ErrorMessage = "A bodyweight exercise moves between 1% and 100% of your body weight")]
    decimal? BodyweightShare = null
);
