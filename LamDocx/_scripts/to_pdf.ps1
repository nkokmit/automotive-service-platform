# Render the generated .docx to PDF via Word COM, then rasterise pages to PNG
# so the layout can be eyeballed.
$ErrorActionPreference = "Stop"
$docx = "D:\automotive-service-platform\LamDocx\Giao-dien-he-thong.docx"
$pdf = "D:\automotive-service-platform\LamDocx\_scripts\preview.pdf"

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open($docx, $false, $true)
    $doc.SaveAs([ref]$pdf, [ref]17)   # 17 = wdFormatPDF
    Write-Output ("pages: " + $doc.ComputeStatistics(2))  # 2 = wdStatisticPages
    $doc.Close($false)
} finally {
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
Write-Output ("pdf: " + (Get-Item $pdf).Length)
