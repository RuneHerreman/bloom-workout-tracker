using Bloom.Main.Modules;
using Bloom.Main.Modules.Auth;
using Bloom.Main.Modules.GenericFoods;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddModules(builder.Configuration);

var app = await builder.Build().UseModules();

if (args is [Module.ImportCommand, .. var files])
    return await app.ImportGenericFoods(files);

if (args is [Module.ImportIdeasCommand, .. var datasets])
    return await app.ImportMealIdeas(datasets);

if (args is [AuthModule.ResetPasswordCommand, .. var rest])
    return await app.PrintPasswordResetLink(rest);

app.Run();
return 0;
