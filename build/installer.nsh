!macro customInstall
  ; Automatically start Saywise after silent installation (interactive install uses runAfterFinish)
  IfSilent 0 +2
    ExecShell "open" "$INSTDIR\Saywise.exe"
!macroend
