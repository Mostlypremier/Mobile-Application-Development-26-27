using Microsoft.Extensions.Logging;

namespace GroupUp;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
        var builder = MauiApp.CreateBuilder();
        builder.UseMauiApp<App>();

        builder.Services.AddSingleton(_ => new HttpClient
        {
            BaseAddress = ServerAddress.Current,
            Timeout = TimeSpan.FromSeconds(20),
        });
        builder.Services.AddSingleton<AppBridge>();
        builder.Services.AddTransient<MainPage>();

#if DEBUG
        // Lets you inspect the page from chrome://inspect or Safari's Develop menu.
        builder.Services.AddHybridWebViewDeveloperTools();
        builder.Logging.AddDebug();
#endif

        return builder.Build();
    }
}
