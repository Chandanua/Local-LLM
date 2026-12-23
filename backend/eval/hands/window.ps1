# A made-up window for the tests of the hands. It writes what happened to it into its title. It closes itself after 3 minutes.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object System.Windows.Forms.Form; $f.Text = 'Jarvis test window'; $f.Size = New-Object System.Drawing.Size(520, 420); $f.StartPosition = 'CenterScreen'
$y = 20; function Put($c, $name, $h = 28) { $c.Location = New-Object System.Drawing.Point(20, $script:y); $c.Size = New-Object System.Drawing.Size(300, $h); $c.AccessibleName = $name; $script:y += $h + 10; $f.Controls.Add($c); $c }
$n = Put (New-Object System.Windows.Forms.TextBox) 'Full name'
$p = Put (New-Object System.Windows.Forms.TextBox) 'Password'; $p.UseSystemPasswordChar = $true
$m = New-Object System.Windows.Forms.TextBox; $m.Multiline = $true; $m = Put $m 'Notes' 90
$c = Put (New-Object System.Windows.Forms.CheckBox) 'Remember me'; $c.Text = 'Remember me'
$b = Put (New-Object System.Windows.Forms.Button) 'Count'; $b.Text = 'Count'; $script:k = 0; $b.Add_Click({ $script:k++; $f.Text = "Jarvis test window $script:k" })
$l = Put (New-Object System.Windows.Forms.ListBox) 'Fruit' 60; [void]$l.Items.AddRange(@('Apple', 'Mango', 'Lemon'))
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 180000; $t.Add_Tick({ $f.Close() }); $t.Start(); $f.Show(); $f.Hide(); $f.Show(); [System.Windows.Forms.Application]::Run($f) # (the first Show is swallowed: the program itself was started hidden)
