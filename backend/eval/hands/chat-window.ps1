# A made-up chat app for the test of send_message: a search field, the list of people, the open chat with its title, its messages, the field to write in and Send. It belongs to
# nobody, nothing leaves it. What was sent is written into the file given as -Log, one line of JSON each. It closes itself after 5 minutes.
param([string]$Log)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$people = @("Amma $([char]0x2764)", 'Amma Office', 'Appa', 'Rohan', 'BCA second year', 'Ravi', 'Ravi')
$f = New-Object System.Windows.Forms.Form; $f.Text = 'Jarvis test chat'; $f.Size = New-Object System.Drawing.Size(900, 640); $f.StartPosition = 'CenterScreen'
function Put($c, $name, $x, $y, $w, $h) { $c.Location = New-Object System.Drawing.Point($x, $y); $c.Size = New-Object System.Drawing.Size($w, $h); $c.AccessibleName = $name; $f.Controls.Add($c); $c }
$search = Put (New-Object System.Windows.Forms.TextBox) 'Search or start a new chat' 10 10 280 28
$list = Put (New-Object System.Windows.Forms.ListBox) 'Chats' 10 50 280 520; $list.ItemHeight = 30; $list.Font = New-Object System.Drawing.Font('Segoe UI', 14)
$title = Put (New-Object System.Windows.Forms.Label) '' 320 10 400 30
$said = Put (New-Object System.Windows.Forms.ListBox) 'Messages' 320 50 540 440; $said.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$write = New-Object System.Windows.Forms.TextBox; $write.Multiline = $true; $write = Put $write 'Type a message' 320 510 440 60
$send = Put (New-Object System.Windows.Forms.Button) 'Send' 780 510 80 60; $send.Text = 'Send'
$script:open = ''; $script:chats = @{}; $script:drafts = @{ 'Appa' = 'my own half sentence' }
function Fill { $q = $search.Text; $list.BeginUpdate(); $list.Items.Clear(); foreach ($p in $people) { if (-not $q -or $p.ToLower().Contains($q.ToLower())) { [void]$list.Items.Add($p) } }; $list.EndUpdate() }
function Show-Chat($p) { if ($script:open) { $script:drafts[$script:open] = $write.Text }; $script:open = $p; $title.Text = $p; $title.AccessibleName = $p; $said.Items.Clear(); foreach ($m in @($script:chats[$p])) { if ($m) { [void]$said.Items.Add($m) } }; $write.Text = [string]$script:drafts[$p] }
function Send-It { $t = $write.Text; if (-not $t.Trim() -or -not $script:open) { return }; $script:chats[$script:open] = @($script:chats[$script:open]) + $t; [void]$said.Items.Add(($t -replace '\s+', ' ')); $write.Text = ''; [IO.File]::AppendAllText($Log, (@{ to = $script:open; text = $t } | ConvertTo-Json -Compress) + "`n") }
$search.Add_TextChanged({ Fill }); $list.Add_SelectedIndexChanged({ if ($list.SelectedItem) { Show-Chat ([string]$list.SelectedItem) } }); $send.Add_Click({ Send-It })
$write.Add_KeyDown({ param($o, $e) if ($e.KeyCode -eq 'Return' -and -not $e.Shift) { $e.SuppressKeyPress = $true; Send-It } })
Fill; Show-Chat 'Rohan'
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 300000; $t.Add_Tick({ $f.Close() }); $t.Start(); $f.Show(); $f.Hide(); $f.Show(); [System.Windows.Forms.Application]::Run($f) # (the first Show is swallowed: the program itself was started hidden)
