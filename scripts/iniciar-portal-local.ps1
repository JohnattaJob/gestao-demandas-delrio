# Usa somente a chave anon do ambiente de homologacao.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$config = Join-Path $env:TEMP ("delrio-status-" + [guid]::NewGuid())
try {
    if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
        throw "Porta 3000 ocupada. Encerre o servidor anterior."
    }
    $kong = "supabase_kong_gestao-demandas-delrio-homologacao"
    $portas = docker port $kong 8000/tcp
    if ($LASTEXITCODE -ne 0 -or !($portas -match ':55321$')) {
        throw "API de homologacao indisponivel."
    }
    New-Item -ItemType Directory -Path "$config\supabase" -Force | Out-Null
    @'
project_id = "gestao-demandas-delrio-homologacao"
[api]
port = 55321
[db]
port = 55322
major_version = 17
[studio]
port = 55323
[local_smtp]
port = 55324
'@ | Set-Content "$config\supabase\config.toml" -Encoding ASCII
    $dados = npx --yes supabase@3.7.0 status --workdir "$config" -o env |
        Where-Object { $_ -match '^(API_URL|ANON_KEY)=' }
    if ($LASTEXITCODE -ne 0 -or !$dados) { throw "Falha ao consultar Supabase local." }
    $dados | node .\scripts\portal-homologacao.mjs
    if ($LASTEXITCODE -ne 0) { throw "Falha ao iniciar portal local." }
} finally {
    Remove-Variable dados -ErrorAction SilentlyContinue
    if (Test-Path $config) { Remove-Item -LiteralPath $config -Recurse -Force }
    Pop-Location
}
