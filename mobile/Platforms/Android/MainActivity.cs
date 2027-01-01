using Android.App;
using Android.Content.PM;
using Android.Content.Res;
using Android.OS;
using Android.Views;
using AndroidX.Core.View;

namespace GroupUp;

[Activity(
    Theme = "@style/Maui.SplashTheme",
    MainLauncher = true,
    LaunchMode = LaunchMode.SingleTop,
    WindowSoftInputMode = SoftInput.AdjustResize,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode
        | ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public class MainActivity : MauiAppCompatActivity
{
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
        if (FindViewById(Android.Resource.Id.Content) is { } content)
        {
            ViewCompat.SetOnApplyWindowInsetsListener(content, new KeyboardInsets());
        }

        MatchBarIcons(Resources?.Configuration);
    }

    public override void OnConfigurationChanged(Configuration newConfig)
    {
        base.OnConfigurationChanged(newConfig);
        MatchBarIcons(newConfig);
    }

    /// <summary>Dark status bar icons on the light theme, and light icons on the dark one.</summary>
    private void MatchBarIcons(Configuration? configuration)
    {
        if (Window is null || configuration is null)
        {
            return;
        }

        var light = (configuration.UiMode & UiMode.NightMask) != UiMode.NightYes;
        if (WindowCompat.GetInsetsController(Window, Window.DecorView) is { } bars)
        {
            bars.AppearanceLightStatusBars = light;
            bars.AppearanceLightNavigationBars = light;
        }
    }
}
