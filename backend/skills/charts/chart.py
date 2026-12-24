"""A chart as a picture. chart.py data.csv out.png --type bar|line|pie|scatter|barh --x COLUMN --y COLUMN[,COLUMN] [--title "..."] [--sum] [--top 10]
data: .csv, .xlsx or .json (list of rows). --sum adds up the rows with the same x."""
import argparse, io, sys, unicodedata
sys.dont_write_bytecode = True
import jarvis_say as say
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import pandas as pd
from matplotlib.font_manager import FontProperties, findfont
from matplotlib.ft2font import FT2Font

# 1,200 or 1,23,456 (Indian). Other commas are a list or a decimal comma: that is not read as a number.
GROUPED = r'-?([1-9][0-9]{0,2}(,[0-9]{3})+|[1-9][0-9]?(,[0-9]{2})*,[0-9]{3})(\.[0-9]+)?'


def need(text):
    """Stops when the font has no letter for something: it would be drawn as an empty box."""
    has = set.intersection(*(set(FT2Font(findfont(FontProperties(weight=w))).get_charmap()) for w in ('normal', 'bold')))
    bad = [c for c in text if ord(c) not in has and unicodedata.category(c) not in ('Cc', 'Cf') and not '\ufe00' <= c <= '\ufe0f']
    if bad:
        what = {unicodedata.name(c, '?').split()[0].title() if unicodedata.category(c)[0] in 'LMN' else f'the sign U+{ord(c):04X}' for c in bad}
        what = ', '.join(sorted('Hindi (Devanagari)' if w == 'Devanagari' else w for w in what))
        sys.exit(f'chart.py: the font here has no letters for {what}. No chart was made. Put the chart inside an Excel or PowerPoint file '
                 'instead (Windows has these letters), or write the words in English.')

USE = 'python .skills/chart.py data.csv chart.png --type bar --x <column of names> --y <column of numbers>'


class Parser(argparse.ArgumentParser):
    def error(self, message):
        say.stop(f'{message[0].upper()}{message[1:]}; use: {USE}', 2)


def main():
    p = Parser(add_help=False)
    p.add_argument('data')
    p.add_argument('out')
    p.add_argument('--type', default='bar', choices=['bar', 'barh', 'line', 'pie', 'scatter'])
    p.add_argument('--x', required=True)
    p.add_argument('--y', required=True)
    p.add_argument('--title', default='')
    p.add_argument('--sum', action='store_true')
    p.add_argument('--top', type=int)
    a = p.parse_args()
    a.data = say.need(a.data, ('.csv', '.tsv', '.txt', '.xlsx', '.json'), USE, guess=True)
    say.out(a.out, ('.png', '.jpg', '.jpeg', '.pdf', '.svg'), USE, a.data)
    say.refuse(a.title, where='the title')
    if a.data.lower().endswith('.xlsx'):
        d = pd.read_excel(a.data)
    elif a.data.lower().endswith('.json'):
        d = pd.read_json(a.data)
    else:
        text = say.text(a.data, USE)
        head = next((t for t in text.splitlines() if t.strip()), '')
        d = pd.read_csv(io.StringIO(text), sep=max((',', ';', '\t'), key=head.count), skipinitialspace=True)
    d.columns = [str(c).strip() for c in d.columns]
    ys = [y.strip() for y in a.y.split(',')]
    for c in [a.x, *ys]:
        if c not in d.columns:
            sys.exit(f'There is no column "{c}". The columns are: {", ".join(d.columns)}')
    odd = []
    for y in ys:
        text = d[y].astype(str).str.replace(r'[%₹$€\s]', '', regex=True)
        text = text.where(~text.str.fullmatch(GROUPED), text.str.replace(',', ''))
        odd += [str(v) for v, t in zip(d[y], text) if ',' in str(t)]
        d[y] = pd.to_numeric(text, errors='coerce')
        if d[y].isna().all():
            sys.exit(f'The column "{y}" holds no numbers.')
    say.refuse(*d.columns, *d[a.x].astype(str), where=a.data)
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
    need(''.join([a.title, a.x, *ys, *x]))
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
    ends = []
    for y in ys[:3]:
        got = d[y].dropna()
        hi, lo = got.idxmax(), got.idxmin()
        ends.append((f'{y}: ' if len(ys) > 1 else '') + f'highest {say.short(x[hi], 20)} {say.number(float(got[hi]))}, lowest {say.short(x[lo], 20)} {say.number(float(got[lo]))}')
    print(f'{a.out}: {len(d)} point{"" if len(d) == 1 else "s"}, {a.type} chart, ' + '; '.join(ends) + (f', {lost} rows without a number were left out' if lost else '')
          + (f'. Not read as numbers: {"; ".join(odd[:5])}' if odd else '') + f'. {say.SAVE}')


if __name__ == '__main__':
    say.run(main, 'python .skills/chart.py data.csv chart.png --x Name --y Number')
