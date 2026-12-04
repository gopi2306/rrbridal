using System.Windows;
using RRBridal.StoreBilling.App.ViewModels;

namespace RRBridal.StoreBilling.App.Views;

public partial class CustomerRegistrationView
{
    public CustomerRegistrationView()
    {
        InitializeComponent();
    }

    private async void GstinBox_OnLostFocus(object sender, RoutedEventArgs e)
    {
        if (DataContext is CustomerRegistrationViewModel vm)
            await vm.LookupGstinOnLostFocusCommand.ExecuteAsync(null);
    }
}
