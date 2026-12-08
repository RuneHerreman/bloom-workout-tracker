using Bloom.Main.Modules;
using Bloom.Main.Modules.GenericFoods;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddModules(builder.Configuration);

var app = await builder.Build().UseModules();

if (args is [Module.ImportCommand, .. var files])
    return await app.ImportGenericFoods(files);

app.Run();
return 0;
