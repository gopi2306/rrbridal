using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net.Mail;
using System.Threading.Tasks;
using System.Windows;
using RRBridal.StoreBilling.App.Services.Ui;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using RRBridal.StoreBilling.App.Services;
using RRBridal.StoreBilling.App.Services.Customers;
using RRBridal.StoreBilling.App.Views;

namespace RRBridal.StoreBilling.App.ViewModels;

public partial class CustomerRegistrationViewModel : ObservableObject
{
    private readonly AppServices _services;
    private readonly CustomerRegistrationService _registrationService;
    private readonly CustomerCodeGenerator _codeGenerator;
    private readonly BillingViewModel _billing;
    private readonly Action _navigateToBilling;

    [ObservableProperty] private string _customerCode = "";
    [ObservableProperty] private string _customerName = "";
    [ObservableProperty] private string _telephone = "";
    [ObservableProperty] private string _mobile = "";
    [ObservableProperty] private string _email = "";
    [ObservableProperty] private string _gstin = "";
    [ObservableProperty] private string _doorNo = "";
    [ObservableProperty] private string _street = "";
    [ObservableProperty] private string _fullAddress = "";
    [ObservableProperty] private string _place = "";
    [ObservableProperty] private string _city = "";
    [ObservableProperty] private string _pincode = "";
    [ObservableProperty] private string _state = "";
    [ObservableProperty] private string _landmark = "";
    [ObservableProperty] private bool _isCreditCustomer;
    [ObservableProperty] private bool _gpsStub;
    [ObservableProperty] private string _statusMessage = "";
    [ObservableProperty] private string _gstinLookupStatus = "";
    [ObservableProperty] private bool _isGstinLookupBusy;

    private string _lastLookedUpGstin = "";

    public CustomerComplianceModel Compliance { get; } = new();
    public IReadOnlyList<string> IndianStateOptions => IndianStates.Names;
    public bool ShowRegisteredFields => Compliance.IsRegistered;
    public bool ShowUnregisteredFields => Compliance.IsUnregistered;
    public bool ShowGstinLookup => Compliance.IsRegistered && _services.GstinLookup.IsEnabled;

    public CustomerRegistrationViewModel(AppServices services, BillingViewModel billing, Action navigateToBilling)
    {
        _services = services;
        _registrationService = new CustomerRegistrationService(services.LocalDb, services.CentralApi, services.StoreContext, services.CentralMode);
        _codeGenerator = new CustomerCodeGenerator(
            services.LocalDb,
            () => services.CentralMode.IsOnlineMode);
        _billing = billing;
        _navigateToBilling = navigateToBilling;
        Compliance.PropertyChanged += OnCompliancePropertyChanged;
        Compliance.Reset();
        State = services.DefaultStateName;
        _services.PosBillingSettings.Changed += OnPosBillingSettingsChanged;
    }

    private void OnPosBillingSettingsChanged()
    {
        var dispatcher = Application.Current?.Dispatcher;
        if (dispatcher == null || dispatcher.CheckAccess())
            RefreshGstinLookupUi();
        else
            dispatcher.BeginInvoke(RefreshGstinLookupUi);
    }

    private void OnCompliancePropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (e.PropertyName is nameof(CustomerComplianceModel.CustomerType)
            or nameof(CustomerComplianceModel.IsRegistered)
            or nameof(CustomerComplianceModel.IsUnregistered))
        {
            if (Compliance.IsUnregistered && !string.IsNullOrWhiteSpace(Gstin))
            {
                Gstin = "";
                GstinLookupStatus = "";
                _lastLookedUpGstin = "";
            }

            OnPropertyChanged(nameof(ShowRegisteredFields));
            OnPropertyChanged(nameof(ShowUnregisteredFields));
            RefreshGstinLookupUi();
        }
    }

    private void RefreshGstinLookupUi()
    {
        OnPropertyChanged(nameof(ShowGstinLookup));
        SearchGstinCommand.NotifyCanExecuteChanged();
    }

    partial void OnGstinChanged(string value) => Compliance.OnGstinEdited(value);
    partial void OnIsGstinLookupBusyChanged(bool value) => SearchGstinCommand.NotifyCanExecuteChanged();

    private bool CanSearchGstin() => ShowGstinLookup && !IsGstinLookupBusy;

    [RelayCommand]
    private void Cancel()
    {
        _navigateToBilling();
    }

    [RelayCommand(CanExecute = nameof(CanSearchGstin))]
    private Task SearchGstin() => LookupGstinAsync(GstinLookupApplyMode.OverwriteAddress, showErrors: true);

    [RelayCommand]
    private Task LookupGstinOnLostFocus() =>
        LookupGstinAsync(GstinLookupApplyMode.FillEmpty, showErrors: false);

    private async Task LookupGstinAsync(GstinLookupApplyMode mode, bool showErrors)
    {
        if (!_services.GstinLookup.IsEnabled || !Compliance.IsRegistered)
            return;

        var gstin = GstinLookupMapper.Normalize(Gstin);
        if (!showErrors && !GstinLookupMapper.IsValidGstin(gstin))
            return;
        if (!showErrors
            && string.Equals(gstin, _lastLookedUpGstin, StringComparison.OrdinalIgnoreCase))
            return;

        IsGstinLookupBusy = true;
        GstinLookupStatus = "Searching GSTIN…";
        try
        {
            var (data, error) = await _services.GstinLookup.LookupAsync(gstin);
            if (data == null)
            {
                GstinLookupStatus = showErrors ? (error ?? "GSTIN not found.") : "";
                if (showErrors && !string.IsNullOrWhiteSpace(GstinLookupStatus))
                    StatusMessage = GstinLookupStatus;
                return;
            }

            var applied = GstinLookupMapper.Apply(
                data,
                new GstinLookupFieldSet
                {
                    Name = CustomerName,
                    DoorNo = DoorNo,
                    Street = Street,
                    FullAddress = FullAddress,
                    City = City,
                    State = State,
                    Pincode = Pincode,
                },
                mode);
            CustomerName = applied.Name;
            DoorNo = applied.DoorNo;
            Street = applied.Street;
            FullAddress = applied.FullAddress;
            City = applied.City;
            State = applied.State;
            Pincode = applied.Pincode;

            _lastLookedUpGstin = GstinLookupMapper.Normalize(data.Gstin);
            Gstin = _lastLookedUpGstin;
            Compliance.IsRegistered = true;
            Compliance.MarkValidated(_lastLookedUpGstin);
            GstinLookupStatus = GstinLookupMapper.StatusMessage(data);
            StatusMessage = GstinLookupStatus;
        }
        finally
        {
            IsGstinLookupBusy = false;
        }
    }

    [RelayCommand]
    private async Task Save()
    {
        StatusMessage = "";
        if (string.IsNullOrWhiteSpace(CustomerName))
        {
            AppDialog.Show("Customer name is required.", "RR Bridal Billing", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        if (string.IsNullOrWhiteSpace(Mobile))
        {
            AppDialog.Show("Mobile number is required.", "RR Bridal Billing", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        if (!string.IsNullOrWhiteSpace(Email) && !IsValidEmail(Email))
        {
            AppDialog.Show("Email address does not look valid.", "RR Bridal Billing", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        var complianceError = Compliance.Validate(Gstin);
        if (complianceError != null)
        {
            AppDialog.Show(complianceError, "RR Bridal Billing", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        try
        {
            StatusMessage = "Generating customer code…";
            CustomerCode = await _codeGenerator.NextAsync();

            StatusMessage = "Saving customer…";
            var payload = new CustomerRegistrationPayload
            {
                CustomerCode = CustomerCode,
                CustomerName = CustomerName,
                Telephone = Telephone,
                Mobile = Mobile,
                Email = Email,
                Gstin = Gstin,
                DoorNo = DoorNo,
                Street = Street,
                FullAddress = FullAddress,
                Place = Place,
                City = City,
                Pincode = Pincode,
                State = State,
                Landmark = Landmark,
                IsCreditCustomer = IsCreditCustomer,
                CustomerType = Compliance.CustomerType,
                GstinValidated = Compliance.GstinValidated,
                KycType = Compliance.KycType,
                KycNumber = Compliance.KycNumber,
            };

            var result = await _registrationService.RegisterAsync(payload);

            var owner = Application.Current.MainWindow;
            var dlg = new CustomerSaveSuccessDialog(result.CentralSyncWarning)
            {
                Owner = owner,
            };
            var goBilling = dlg.ShowDialog() == true;

            if (goBilling)
            {
                _billing.ApplyCustomerRegistration(result);
                _navigateToBilling();
            }
            else
                ClearForm();

            StatusMessage = goBilling
                ? "Customer applied to billing."
                : "Customer saved. You can register another or open Billing when ready.";
        }
        catch (Exception ex)
        {
            StatusMessage = "";
            AppDialog.Show($"Could not save customer: {ex.Message}", "RR Bridal Billing", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    public void ClearForm()
    {
        CustomerCode = "";
        CustomerName = "";
        Telephone = "";
        Mobile = "";
        Email = "";
        Gstin = "";
        DoorNo = "";
        Street = "";
        FullAddress = "";
        Place = "";
        City = "";
        Pincode = "";
        State = _services.DefaultStateName;
        Landmark = "";
        IsCreditCustomer = false;
        GpsStub = false;
        StatusMessage = "";
        GstinLookupStatus = "";
        _lastLookedUpGstin = "";
        Compliance.Reset();
        OnPropertyChanged(nameof(ShowRegisteredFields));
        OnPropertyChanged(nameof(ShowUnregisteredFields));
        RefreshGstinLookupUi();
    }

    private static bool IsValidEmail(string email)
    {
        try
        {
            _ = new MailAddress(email);
            return true;
        }
        catch
        {
            return false;
        }
    }
}
