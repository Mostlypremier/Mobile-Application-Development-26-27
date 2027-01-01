using Android.Views;
using AndroidX.Core.View;
using Insets = AndroidX.Core.Graphics.Insets;
using View = Android.Views.View;

namespace GroupUp;

/// <summary>
/// Shrinks the app to fit above the keyboard. SafeAreaEdges="All" in MainPage.xaml does not do
/// this for a HybridWebView, so the keyboard used to cover the chat box.
/// </summary>
public sealed class KeyboardInsets : Java.Lang.Object, IOnApplyWindowInsetsListener
{
    public WindowInsetsCompat? OnApplyWindowInsets(View? view, WindowInsetsCompat? insets)
    {
        var keyboard = insets?.GetInsets(WindowInsetsCompat.Type.Ime())?.Bottom ?? 0;
        view?.SetPadding(0, 0, 0, keyboard);
        if (insets is null || keyboard == 0)
        {
            return insets;
        }

        // The keyboard also covers the navigation bar, so the page must not leave room for either again.
        var bar = insets.GetInsets(WindowInsetsCompat.Type.NavigationBars())!;
        return new WindowInsetsCompat.Builder(insets)
            .SetInsets(WindowInsetsCompat.Type.Ime(), Insets.None)!
            .SetInsets(WindowInsetsCompat.Type.NavigationBars(), Insets.Of(bar.Left, bar.Top, bar.Right, 0))!
            .Build();
    }
}
