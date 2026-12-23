"""A chart as a picture. chart.py data.csv out.png --type bar|line|pie|scatter|barh --x COLUMN --y COLUMN[,COLUMN] [--title "..."] [--sum] [--top 10]
data: .csv, .xlsx or .json (list of rows). --sum adds up the rows with the same x."""
import argparse, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import pandas as pd

p = argparse.ArgumentParser(usage=__doc__)
p.add_argument('data')
p.add_argument('out')
p.add_argument('--type', default='bar', choices=['bar', 'barh', 'line', 'pie', 'scatter'])
p.add_argument('--x', required=True)
p.add_argument('--y', required=True)
p.add_argument('--title', default='')
p.add_argument('--sum', action='store_true')
p.add_argument('--top', type=int)
a = p.parse_args()
d = pd.read_excel(a.data) if a.data.lower().endswith('.xlsx') else pd.read_json(a.data) if a.data.lower().endswith('.json') else pd.read_csv(a.data)
d.columns = [str(c).strip() for c in d.columns]
ys = [y.strip() for y in a.y.split(',')]
for c in [a.x, *ys]:
    if c not in d.columns:
        sys.exit(f'There is no column "{c}". The columns are: {", ".join(d.columns)}')
for y in ys:
    d[y] = pd.to_numeric(d[y].astype(str).str.replace(r'[,%₹$€\s]', '', regex=True), errors='coerce')
    if d[y].isna().all():
        sys.exit(f'The column "{y}" holds no numbers.')
before = len(d)
d = d.dropna(subset=ys, how='all').reset_index(drop=True)
lost = before - len(d)
if a.sum:
    d = d.groupby(a.x, sort=False)[ys].sum().reset_index()
if a.top:
    d = d.sort_values(ys[0], ascending=False).head(a.top)
plt.rcParams.update({'font.size': 12, 'axes.spines.top': False, 'axes.spines.right': False})
fig, ax = plt.subplots(figsize=(10, 5.6), layout='constrained')
colors = ['#1F6FB2', '#E07B39', '#3A9D6E', '#8A5FBF', '#C2445A', '#7A7A7A']
x = d[a.x].astype(str)
if a.type == 'pie':
    if (d[ys[0]] < 0).any():
        sys.exit('A pie cannot show numbers below zero. Use bar.')
    ax.pie(d[ys[0]], labels=x, autopct='%1.0f%%', colors=colors, startangle=90, counterclock=False)
elif a.type == 'scatter':
    ax.scatter(pd.to_numeric(d[a.x]), d[ys[0]], color=colors[0])
elif a.type == 'line':
    for k, y in enumerate(ys):
        ax.plot(x, d[y], marker='o', color=colors[k % 6], label=y, linewidth=2)
else:
    n, wide = len(ys), 0.8 / len(ys)
    for k, y in enumerate(ys):
        at = [i + (k - (n - 1) / 2) * wide for i in range(len(d))]
        bars = ax.barh(at, d[y], wide, color=colors[k % 6], label=y) if a.type == 'barh' else ax.bar(at, d[y], wide, color=colors[k % 6], label=y)
        if len(d) * n <= 24:
            ax.bar_label(bars, fmt='{:,.6g}', padding=3, fontsize=10)
    if a.type == 'barh':
        ax.set_yticks(range(len(d)), x)
        ax.invert_yaxis()
    else:
        ax.set_xticks(range(len(d)), x)
if a.type != 'pie':
    if a.type == 'barh':
        ax.set_xlabel(ys[0] if len(ys) == 1 else '')
    else:
        ax.set_xlabel(a.x)
        ax.set_ylabel(ys[0] if len(ys) == 1 else '')
        if len(d) > 8 and a.type != 'scatter':
            ax.tick_params(axis='x', rotation=45)
        ax.grid(axis='y', alpha=0.25)
        ax.set_axisbelow(True)
    if len(ys) > 1:
        ax.legend(frameon=False)
ax.set_title(a.title or f'{", ".join(ys)} by {a.x}', fontsize=15, fontweight='bold')
fig.savefig(a.out, dpi=150)
print(f'{a.out}: {len(d)} points' + (f', {lost} rows without a number were left out' if lost else ''))
