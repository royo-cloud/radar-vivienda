; Al desinstalar se quita también del arranque de Windows. Si es una actualización, el
; programa se vuelve a apuntar solo la próxima vez que se abre.
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.royo-cloud.radar-vivienda"
!macroend
