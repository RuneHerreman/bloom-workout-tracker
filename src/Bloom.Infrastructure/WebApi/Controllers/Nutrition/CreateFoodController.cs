using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Barcodes">EAN/UPC/GTIN codes (or a store's 6–7 digits) that find this food when scanned. Left out on an update, they stay as they are.</param>
/// <param name="MoveBarcodes">A barcode already on another of your foods is refused (409) unless this is true, which moves it here.</param>
public sealed record FoodBody(
    [Required, MaxLength(120)] string Name,
    [MaxLength(80)] string? Brand,
    [Required] NutrientsData Per100G,
    [MaxLength(10)] IReadOnlyList<ServingSizeData>? Servings = null,
    [MaxLength(16)] string? Icon = null,
    [MaxLength(10)] IReadOnlyList<string>? Barcodes = null,
    bool? MoveBarcodes = null);

public sealed record CreateFoodRequest(
    [FromBody] FoodBody Body,
    [FromServices] IUseCase<CreateFoodInput, CreateFoodOutput> UseCase
);

public static class CreateFoodController
{
    public static async Task<Created<FoodData>> Invoke([AsParameters] CreateFoodRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new CreateFoodInput(b.Name, b.Brand, b.Per100G, b.Servings, b.Icon, b.Barcodes, b.MoveBarcodes ?? false), ct);
        return TypedResults.Created($"/api/food/foods/{output.Food.Id}", output.Food);
    }
}
