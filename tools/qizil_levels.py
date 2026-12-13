"""Qizil To'p darajalari: koordinatalar bo'yicha quriladi, TS faylga eksport qilinadi."""
import json, sys

class L:
    def __init__(s, name, w, h, par):
        s.name, s.w, s.h, s.par = name, w, h, par
        s.g = [['.']*w for _ in range(h)]
        for x in range(w): s.g[0][x] = s.g[h-1][x] = '#'
        for y in range(h): s.g[y][0] = s.g[y][w-1] = '#'
    def put(s, x, y, ch): s.g[y][x] = ch
    def rect(s, x0, y0, x1, y1, ch='#'):
        for y in range(y0, y1+1):
            for x in range(x0, x1+1): s.g[y][x] = ch
    def rows(s): return [''.join(r) for r in s.g]

levels = []

# ---------------------------------------------------------------- 1. Birinchi qadam
a = L("Birinchi qadam", 66, 10, 40)
a.put(2, 8, 'S')
a.rect(8, 8, 9, 8)                       # 1 plitkali zina
a.rect(14, 7, 16, 8); a.put(15, 6, 'O')  # 2 plitkali blok, ustida halqa
a.put(20, 8, '/'); a.rect(21, 8, 24, 8); a.put(25, 8, '\\'); a.put(23, 7, 'O')
a.put(30, 8, '^'); a.put(31, 8, '^')     # tikanlar — sakrab o'tish
a.put(35, 8, 'O')
a.put(38, 8, 'C')                        # checkpoint
a.rect(42, 7, 47, 8, '~'); a.put(44, 7, 'O')   # suv havzasi
a.rect(51, 7, 51, 8); a.put(51, 6, 'L')  # ustun ustida jon
a.put(57, 8, 'O')
a.put(62, 8, 'E')
levels.append(a)

# ---------------------------------------------------------------- 2. G'ishtli g'or
b = L("G'ishtli g'or", 76, 12, 60)
b.put(2, 10, 'S')
b.rect(1, 1, 75, 3)                      # qalin shift
b.rect(1, 4, 5, 4); b.put(6, 4, 'F')   # shiftdan tushuvchi qiyalik
b.rect(9, 9, 11, 10); b.put(8, 10, '/'); b.put(10, 8, 'O')
b.put(15, 10, 'H')                       # gorizontal dushman
b.rect(19, 9, 19, 10); b.rect(20, 7, 22, 10); b.put(21, 6, 'O')   # zina: 2 + 2
b.rect(23, 9, 24, 10)
b.put(28, 10, '^'); b.put(29, 10, '^'); b.put(30, 10, '^')
b.put(29, 4, 'v'); b.put(30, 4, 'v')     # shiftda tikan
b.put(33, 10, 'C')
b.rect(36, 4, 40, 6); b.put(36, 7, '7'); b.put(40, 7, 'F'); b.rect(37, 7, 39, 7)  # past shift — engashib o'tish
b.put(38, 10, 'O')
b.put(44, 9, 'V')                        # vertikal dushman
b.rect(48, 10, 52, 10, '~'); b.rect(48, 9, 52, 9, '~')
b.put(50, 9, 'O')
b.rect(56, 9, 56, 10); b.rect(57, 8, 57, 10); b.put(58, 10, '\\')
b.put(57, 7, 'L')
b.put(63, 10, 'H')
b.put(68, 10, 'O')
b.put(73, 10, 'E')
levels.append(b)

# ---------------------------------------------------------------- 3. Suv osti qal'asi
c = L("Suv osti qal'asi", 84, 14, 75)
c.put(2, 12, 'S')
c.rect(6, 11, 10, 12); c.put(5, 12, '/'); c.put(7, 10, 'O')
c.rect(11, 9, 11, 12)                    # zinapoya devorga
# katta suv havzasi (chuqurlik 6)
c.rect(13, 7, 34, 12, '~')
c.rect(12, 7, 12, 12)                    # chap devor
c.put(12, 6, 'C')
c.rect(16, 12, 17, 12, '^'); c.rect(24, 12, 25, 12, '^')   # tubdagi tikanlar
c.put(18, 7, 'O'); c.put(27, 7, 'O')
c.put(21, 10, 'H'); c.put(31, 9, 'V')
c.rect(35, 7, 35, 12)                    # o'ng devor
c.put(38, 12, 'C')
c.rect(41, 11, 42, 12); c.rect(43, 9, 44, 12); c.put(44, 8, 'O')
c.rect(45, 9, 46, 12, '~'); c.rect(47, 9, 47, 12)
c.put(49, 12, '^'); c.put(50, 12, '^')
c.put(54, 12, 'H')
c.rect(58, 11, 59, 12); c.rect(60, 9, 61, 12); c.put(62, 9, '\\'); c.rect(62, 10, 62, 12)
c.rect(60, 4, 66, 5); c.put(63, 6, 'v')
c.put(61, 8, 'L')
c.rect(66, 10, 72, 12, '~'); c.put(69, 10, 'O')
c.rect(65, 11, 65, 12); c.rect(73, 11, 73, 12)
c.put(77, 12, 'O')
c.put(81, 12, 'E')
levels.append(c)

out = [{"name": l.name, "par": l.par, "map": l.rows()} for l in levels]
for l in levels:
    print(f"--- {l.name} ({l.w}x{l.h})"); print('\n'.join(l.rows()))
ts = "/* Avtomatik yaratilgan: tools/qizil_levels.py. Darajani o'zgartirish uchun xaritani tahrirla.\n" \
     "   Belgilar: # g'isht, / \\ qiyalik, 7 F shift-qiyalik, ~ suv, ^ v tikan, S start, O halqa,\n" \
     "   C checkpoint, L jon, E chiqish, H/V dushman (gorizontal/vertikal). */\n" \
     "import type { LevelData } from './world';\n\nexport const LEVELS: LevelData[] = " + json.dumps(out, ensure_ascii=False, indent=2) + ";\n"
open(sys.argv[1], 'w').write(ts)
