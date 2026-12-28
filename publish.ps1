$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-Checked($program, [string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "$program 执行失败，请查看上方提示。" }
}
$portable = Join-Path (Split-Path $PSScriptRoot -Parent) 'wh-morning-check/github-cli/bin'
if (Test-Path (Join-Path $portable 'gh.exe')) { $env:Path = "$portable;$env:Path" }
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (!$gh) {
    $installed = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
    if (Test-Path -LiteralPath $installed) { $gh = Get-Item -LiteralPath $installed }
    else { throw '请先从 https://cli.github.com 安装 GitHub CLI，然后再次打开发布窗口。' }
}
$cli = $gh.Source
if (!$cli) { $cli = $gh.FullName }
& $cli auth status --hostname github.com *> $null
if ($LASTEXITCODE -ne 0) { Invoke-Checked $cli @('auth','login','--hostname','github.com','--web','--git-protocol','https','--scopes','repo,workflow') }
$login = (& $cli api user --jq .login).Trim()
if (!$login) { throw '无法确认 GitHub 登录账号。' }
$repo = "$login/wuhan-job-morning"
Write-Host "准备公开发布到 $repo。请确认账号正确。"
if ((Read-Host '输入 YES 发布') -cne 'YES') { return }
if (!(Test-Path -LiteralPath '.git')) {
    Invoke-Checked git @('init','-b','main')
    Invoke-Checked git @('add','--','.github/workflows/morning.yml','collector','web','tests','package.json','package-lock.json','.gitignore','README.md','publish.ps1','发布到GitHub.cmd')
    Invoke-Checked git @('-c','user.name=Wuhan Morning','-c','user.email=morning@users.noreply.github.com','commit','-m','发布小陈求职早报')
}
$remote = if ((git remote) -contains 'origin') { git remote get-url origin }
if (!$remote) { Invoke-Checked $cli @('repo','create',$repo,'--public','--source','.','--remote','origin') }
elseif ($remote.TrimEnd('/') -notin @("https://github.com/$repo.git","https://github.com/$repo","git@github.com:${repo}.git")) {throw '本地仓库的 origin 与所选账号不一致。'}
Invoke-Checked $cli @('auth','setup-git','--hostname','github.com')
Invoke-Checked git @('push','-u','origin','main')
& $cli api "repos/$repo/pages" *> $null
if($LASTEXITCODE -ne 0){Invoke-Checked $cli @('api','-X','POST',"repos/$repo/pages",'-f','build_type=workflow')}
else {Invoke-Checked $cli @('api','-X','PUT',"repos/$repo/pages",'-f','build_type=workflow')}
Invoke-Checked $cli @('workflow','run','morning.yml','--repo',$repo,'--ref','main')
Write-Host "运行日志 https://github.com/$repo/actions"
Write-Host "首次部署成功后访问 https://$login.github.io/wuhan-job-morning/"

for ($i=0;$i -lt 12;$i++) {
    Start-Sleep -Seconds 5
    $run = & $cli run list --repo $repo --workflow morning.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId'
    if ($run -match '^\d+$') {
        Invoke-Checked $cli @('run','watch',$run,'--repo',$repo,'--exit-status')
        Write-Host "手动发布已完成。每天北京时间 07:15 计划采集，可查看 schedule 运行摘要和网页时间。"
        break
    }
}
