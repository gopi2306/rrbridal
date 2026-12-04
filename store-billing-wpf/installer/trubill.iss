; TruBill Windows installer.
; Compile from publish-store-billing-client.ps1:
;   ISCC /DSourceDir=... /DOutputDir=... trubill.iss
;
; First install copies .env from beside setup.exe when the install folder has none.
; Upgrades replace trubill.exe. If a .env sits beside setup.exe, its store/counter/API keys
; (STORE_ID, DEVICE_ID, POS_COUNTER, CENTRAL_API_BASE, PREFER_CENTRAL_ONLINE) are applied to the
; installed .env; all other lines in the installed .env are kept.

#ifndef SourceDir
  #define SourceDir "..\dist\trubill-win-x64-single"
#endif
#ifndef OutputDir
  #define OutputDir "..\dist\trubill-win-x64-single"
#endif
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{8F3C1A2E-6B47-4D91-9C0E-5A7B2D4F8E11}
AppName=TruBill
AppVersion={#AppVersion}
AppPublisher=RR Bridal
DefaultDirName={autopf}\TruBill
DefaultGroupName=TruBill
DisableProgramGroupPage=yes
OutputDir={#OutputDir}
OutputBaseFilename=setup
SetupIconFile=..\src\RRBridal.StoreBilling.App\Resources\Assets\TruBill.ico
UninstallDisplayIcon={app}\trubill.exe
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=force
RestartApplications=no
WizardStyle=modern

[Files]
Source: "{#SourceDir}\trubill.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\TruBill"; Filename: "{app}\trubill.exe"
Name: "{autodesktop}\TruBill"; Filename: "{app}\trubill.exe"

[Run]
Filename: "{app}\trubill.exe"; Description: "Launch TruBill"; Flags: nowait postinstall skipifsilent

[Code]
const
  // Values written by the central download API for a store + counter.
  ManagedEnvKeys = ',STORE_ID,DEVICE_ID,POS_COUNTER,CENTRAL_API_BASE,PREFER_CENTRAL_ONLINE,';

function EnvKeyOf(const Line: String): String;
var
  P: Integer;
begin
  P := Pos('=', Line);
  if P > 1 then
    Result := Uppercase(Trim(Copy(Line, 1, P - 1)))
  else
    Result := '';
end;

function IsManagedEnvKey(const Key: String): Boolean;
begin
  Result := (Key <> '') and (Pos(',' + Key + ',', ManagedEnvKeys) > 0);
end;

// Apply the managed keys from SrcEnv onto DestEnv; every other line in DestEnv is left alone
// (e.g. offline / ZeroTier Mongo settings added by hand).
procedure MergeManagedEnv(const SrcEnv, DestEnv: String);
var
  Src, Dest: TStringList;
  I, J: Integer;
  Key: String;
  Found: Boolean;
begin
  Src := TStringList.Create;
  Dest := TStringList.Create;
  try
    Src.LoadFromFile(SrcEnv);
    Dest.LoadFromFile(DestEnv);
    for I := 0 to Src.Count - 1 do
    begin
      Key := EnvKeyOf(Src[I]);
      if not IsManagedEnvKey(Key) then
        Continue;
      Found := False;
      for J := 0 to Dest.Count - 1 do
      begin
        if EnvKeyOf(Dest[J]) = Key then
        begin
          Dest[J] := Trim(Src[I]);
          Found := True;
          Break;
        end;
      end;
      if not Found then
        Dest.Add(Trim(Src[I]));
    end;
    Dest.SaveToFile(DestEnv);
  finally
    Src.Free;
    Dest.Free;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  SrcEnv, DestEnv: String;
begin
  if CurStep <> ssPostInstall then
    Exit;

  SrcEnv := ExpandConstant('{src}\.env');
  if not FileExists(SrcEnv) then
    Exit;

  DestEnv := ExpandConstant('{app}\.env');
  if not FileExists(DestEnv) then
  begin
    FileCopy(SrcEnv, DestEnv, False);
    Exit;
  end;

  // Upgrade / reinstall: a .env beside setup.exe was downloaded on purpose, so apply its
  // store/counter/API values instead of silently keeping a stale CENTRAL_API_BASE.
  try
    MergeManagedEnv(SrcEnv, DestEnv);
  except
    Log('Could not merge .env: ' + GetExceptionMessage);
  end;
end;
