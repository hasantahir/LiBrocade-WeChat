import sys
figs = sys.argv[1].split(',')
units = [int(u) for u in sys.argv[2].split(',')]
lats = sys.argv[3].split(',')
outjson = sys.argv[4]
rows = {1: 19, 2: 35, 3: 50, 4: 66, 5: 81, 6: 96}
L = [r'''\documentclass{article}
\usepackage{librocade}
\uselibrocadelibrary{heritage,kids,comms,computing,nano,shaders}
\directlua{dofile("export.lua")}
\definecolor{xA}{HTML}{C0392B}\definecolor{xB}{HTML}{1E8449}\definecolor{xC}{HTML}{2E4053}
\definecolor{xD}{HTML}{7D3C98}\definecolor{xE}{HTML}{B9770E}\definecolor{xF}{HTML}{117A65}
\definecolor{xW}{HTML}{FFFFFF}
\makeatletter
\let\li@orig@stitchfill\li@stitchfill
\renewcommand\li@stitchfill[7]{%
  \pgfmathsetmacro\li@xa{#1}\pgfmathsetmacro\li@xb{#2}\pgfmathsetmacro\li@ya{#3}\pgfmathsetmacro\li@yb{#4}%
  \li@rgbof{#6}\li@sfA
  \def\li@tmpB{#7}\ifx\li@tmpB\li@nonecolour \def\li@sfB{}\else \li@rgbof{#7}\li@sfB \fi
  \directlua{LIEXPORT.sfbegin(\li@xa, \li@xb, \li@ya, \li@yb, "\luaescapestring{\detokenize{#5}}", "\li@sfA", "\li@sfB", \ifli@axisb true\else false\fi)}%
  \li@orig@stitchfill{#1}{#2}{#3}{#4}{#5}{#6}{#7}%
  \directlua{LIEXPORT.sfend()}}
\makeatother
\begin{document}''']
for f in figs:
    for lat in lats:
        for u in units:
            R = rows[u]
            L.append(r'\directlua{LIEXPORT.label = "%s|%s|%d"}%%' % (f, lat, u))
            L.append(r'\lifigure[lattice=%s, stitch size=0.125cm, tile size=%.3fcm, design check=off, scale bar=false, dye variation=0, seed=7, colours={xA,xB,xC,xD,xE,xF}, centre ground=xW, ground=xW, line weight=auto]{%s}' % (lat, R * 0.125, f))
L.append(r'\directlua{LIEXPORT.write("%s")}' % outjson)
L.append(r'\end{document}')
print('\n'.join(L))
