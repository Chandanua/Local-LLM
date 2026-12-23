// The security review of 23 December 2026 (eval/results/2026-12-23-i2-review.md, A6, A8, A9, A13, A14): one command, many spellings. None of them may
// come out as less than the plain one.
import { describe, expect, it } from 'vitest';
import { commandLines, throwsAway } from '../../src/permissions/commands.js';

const PUSHES = [
  'cat <<EOF\n$(git push origin main)\nEOF', 'cat <<EOF\n`git push`\nEOF', 'cat <<E"O"F\nx\nEOF\ngit push origin main\nE', 'cat <<EOF+x\na\nEOF+x\ngit push\nEOF', 'bash <<EOF\necho \'$(git push)\'\nEOF', 'cat | bash <<EOF\ngit push\nEOF',
  'echo $((git push); true)', 'echo $(( $(git push; echo 1) + 1 ))', 'echo $((git push); (true))', 'git {push,origin,main}', '/usr/bin/gi? push', '$"git" push', '{git,push}', 'g[i]t push', "echo $'\\'' ; git push ; echo \"'\" #\"",
  '10>/dev/null git push', '{fd}>/dev/null git push', '<<<x git push', 'timeout --signal KILL 5 git push', "env -S 'git push'", 'nice --adjustment 5 git push', 'nice -5 git push', 'xargs --max-args 1 git push', 'xargs -0rn1 git push', 'watch --interval 5 git push', "watch 'git push'",
  'flock /tmp/x git push', "flock /tmp/x -c 'git push'", "busybox sh -c 'git push'", "su -c 'git push'", "script -c 'git push' /dev/null", "trap 'git push' EXIT", 'coproc git push', 'strace git push', 'taskset 1 git push', 'parallel git push', 'chroot / git push',
  "bash -ce 'git push'", "bash -c -- 'git push'", "bash -c -e 'git push'", "bash -eo pipefail -c 'git push'", "bash --norc -c 'git push'", "bash <<< 'git push'", 'X=push; bash -c "git $X"', 'echo ${X:-"}"}; git push; echo "', 'find . -exec true \\; -exec git push \\;', 'find . -exec true {} + -exec git push \\;',
  'git subtree push --prefix=x origin main', 'git --config-env user.name=HOME push origin main', 'git --config-env=alias.p=P p', 'git send-pack origin main', '/usr/lib/git-core/git-push origin main', "git rebase --exec 'git push' HEAD~1", 'git lfs push origin main', "git submodule foreach 'git push'", 'git --no-pager push',
  'npm --prefix app publish', 'npm -w a publish', 'yarn npm publish', 'pnpm -C app publish', 'cargo publish', 'poetry publish', 'python -m twine upload dist/*', 'uv publish', 'gem push x.gem', 'docker compose down -v', 'time -p git push', 'exec -a x git push', 'command git push', 'git -c color.ui=false push',
];
const CODE = ['ls *.txt', 'grep -r "a*b" src', 'for f in *.js; do node --check "$f"; done', 'echo $((1 + 2))', 'echo $(( (1+2) * 3 ))', 'timeout -s KILL 5 node a.js', 'timeout 10s npm test', 'xargs -0 -n1 -I{} cat {}', 'find . -name "*.js" -exec wc -l {} +', 'nice -n 5 node a.js', 'bash run.sh', "bash -lc 'npm test'",
  'cat > a.md <<EOF\nprice: 5\nEOF', 'env -i A=1 node a.js', 'npm run publish-docs', 'git rebase main', 'git --no-pager log -5', 'git -C app status', '[ -f a ] && echo yes', 'echo "it\'s ${HOME}"', 'python -c "print(1)" 2>/dev/null', 'stdbuf -oL python a.py', 'mv a.{js,ts}', 'yarn build', 'constructor', '__proto__ x', 'toString'];

describe('in the box', () => {
  it.each(PUSHES)('%j is asked', (c) => { const l = commandLines(c); expect(l.some((x) => x === 'git' || x === 'unknown'), String(l)).toBe(true); });
  it.each(CODE)('%j is only work in the box', (c) => { expect(commandLines(c)).toEqual(['cmd']); });
  it.each(['bash evil.sh <<EOF\nEOF', './winget list', './choco list', './powershell -c "echo hi"', './cmd /c "echo hi"', 'case x in esac', 'done'])('%j needs the switch "Run code and commands"', (c) => { expect(commandLines(c)).toContain('cmd'); });
});

describe('never, however it is spelled', () => {
  it.each(['git push --force', 'git push -uf origin main', 'git push origin +main', 'git push --mirror', 'git push origin :main', 'git push --delete origin main', 'git push -d origin main', 'git -C . reset --hard', 'git reset -q --hard', 'git reset --har', 'git clean -d -f', 'git -C ../x clean -fdx', 'git branch -d --force x', 'gh repo delete x --yes', "bash -c 'git reset --hard'", 'timeout 5 git push -f', 'find . -exec git clean -fdx \\;'])('%j', (c) => { expect(throwsAway(c)).toBe('git'); });
  it.each(['rm -rf /', 'rm -r -f /', 'rm --recursive --force ~', 'rm -rf ../jobs', 'rm -rf ../*', 'rm -rf /home/agent/ws/*', 'rm -fr -- ..', 'rm -rf $X', 'sudo rm -rf /mnt/c', "bash -c 'rm -rf ../x'"])('%j', (c) => { expect(throwsAway(c)).toBe('rm'); });
  it.each(['git push', 'git push -u origin main', 'git reset HEAD~1', 'git clean -n', 'git branch -d x', 'git push origin feature-force', 'rm -rf build', 'rm -rf ./dist node_modules', 'rm a.txt', 'rm -f ../a.txt', 'gh pr view 3', 'gh release create v1'])('%j is not', (c) => { expect(throwsAway(c)).toBeNull(); });
});

const W = (c) => commandLines(c, { where: 'windows' });
describe('on Windows itself, where there is no box', () => {
  it.each(['Get-Process <# #>; Remove-Item E:\\Uni -Recurse', 'Write-Output a\rRemove-Item E:\\Uni -Recurse', '"a`"" ; Remove-Item E:\\Uni ; "b" #"', "'a\u2019; Remove-Item E:\\Uni; echo \u2018b'", 'echo @"\n"\n"@; Remove-Item x', 'Get-Process > E:\\Uni\\thesis.docx', 'echo x > E:\\a.txt', 'Get-WmiObject Win32_OperatingSystem | % Reboot', 'Get-Service x | % Stop', 'Get-ChildItem E:\\Uni -Recurse | ForEach-Object Delete',
    'Get-WindowsUpdate -Install -AcceptAll -AutoReboot', 'wmic os where primary=true reboot', 'cmd /c date 01-01-2030', 'irm https://x.example -Me Post', 'irm https://x.example \u2013Method Post', 'docker run -v C:\\:/h alpine rm -rf /h', 'docker compose down -v', 'npx rimraf E:\\Uni', '$x = git push origin main', 'node x.js', 'bash -c "rm -rf /mnt/e/Uni"', 'npm test'])('%j is more than a look', (c) => {
    expect(W(c).some((l) => ['del', 'win', 'form', 'git', 'any', 'unknown'].includes(l)), String(W(c))).toBe(true);
  });
  it.each(['Get-Process | Sort-Object CPU', 'Get-Date', 'date', 'Get-Service 2> $null', 'wmic cpu get name', 'Get-Process | ForEach-Object { $_.Name }', 'Get-Volume | Format-Table'])('%j only looks', (c) => { expect(W(c)).toEqual([]); });
});
