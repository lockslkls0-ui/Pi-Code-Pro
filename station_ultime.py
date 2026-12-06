import sys, os, time, math, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from numpy.lib.stride_tricks import sliding_window_view

sys.set_int_max_str_digits(10_050_000)

try:
    font_titre = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 32)
    font_sous = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    font_texte = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 20)
    font_code = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 19)
except:
    font_titre = font_sous = font_texte = font_code = ImageFont.load_default()

PALETTE_ADN = np.vstack((
    np.array([15, 23, 42], dtype=np.uint8),    # A = Bleu nuit
    np.array([6, 182, 212], dtype=np.uint8),    # T = Cyan
    np.array([244, 63, 94], dtype=np.uint8),    # C = Rose corail
    np.array([250, 204, 21], dtype=np.uint8)    # G = Or
))

def composer_musique(seq, fichier_wav):
    sr = 44100
    duree = 0.09
    freqs = [220.00, 261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99]
    audio = bytearray()
    for c in seq:
        t = np.linspace(0, duree, int(sr * duree), False)
        env = np.sin(np.pi * t / duree)
        onde = 0.4 * env * (np.sin(2 * np.pi * freqs[c] * t) + 0.3 * np.sin(4 * np.pi * freqs[c] * t))
        audio.extend((onde * 32767).astype(np.int16).tobytes())
    with wave.open(fichier_wav, 'w') as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(audio)

def preparer_donnees(mode, chemin_fichier=None):
    if mode == "OR_10M":
        fichier = "phi_10m.txt"
        if not os.path.exists(fichier):
            print("[Calcul] Génération de 10 000 000 de décimales du Nombre d'Or (rapide)...")
            t0 = time.time()
            N = 10_000_000
            phi_int = (10**N + math.isqrt(5 * 10**(2*N))) // 2
            with open(fichier, "w") as f:
                f.write(str(phi_int)[1:N+1])
            print(f"[OK] 10 millions de décimales générées en {time.time()-t0:.2f}s !")
        with open(fichier, "r") as f:
            raw = f.read().strip()
        return "NOMBRE_D_OR_10M", np.frombuffer(raw.encode('ascii'), dtype=np.uint8) - 48
    
    elif mode == "FICHIER" and chemin_fichier:
        nom = os.path.basename(chemin_fichier)
        print(f"[Microscope] Conversion du fichier '{nom}' en flux numérique brut...")
        with open(chemin_fichier, "rb") as f:
            octets = np.frombuffer(f.read(), dtype=np.uint8)
        # Convertit chaque octet (0-255) en 3 chiffres décimaux exacts
        centaines = octets // 100
        dizaines = (octets // 10) % 10
        unites = octets % 10
        digits = np.column_stack((centaines, dizaines, unites)).ravel()
        return f"FICHIER_{nom}", digits

def lancer_station(mode, chemin_fichier=None):
    nom_projet, digits = preparer_donnees(mode, chemin_fichier)
    dossier = f"labo_{nom_projet}"
    os.makedirs(dossier, exist_ok=True)
    n_total = len(digits)
    print(f"\n=== EXPLORATION DE {n_total:,} CHIFFRES ({nom_projet}) PAR BLOCS DE 1 MILLION ===")

    stats = {
        "max_rep": 0, "chiffre_rep": 0, "pos_rep": 0,
        "genes_complets": [],
        "palindromes": [],
        "symetries": []
    }

    taille_bloc = 1_000_000
    chevauchement = 100  # Pour ne jamais couper une découverte entre deux blocs !

    for debut in range(0, n_total, taille_bloc):
        fin = min(debut + taille_bloc + chevauchement, n_total)
        bloc = digits[debut:fin]
        if len(bloc) < 64:
            break

        # 1. Répétitions consécutives
        diffs = np.diff(bloc)
        ch = np.where(diffs != 0)[0] + 1
        starts = np.concatenate(([0], ch))
        lengths = np.concatenate((ch, [len(bloc)])) - starts
        loc_max = int(np.max(lengths))
        if loc_max > stats["max_rep"]:
            idx_max = int(starts[np.argmax(lengths)])
            stats["max_rep"] = loc_max
            stats["chiffre_rep"] = int(bloc[idx_max])
            stats["pos_rep"] = debut + idx_max + 1

        # 2. Chasseur d'ADN intelligent (Gènes complets)
        bases_idx = bloc % 4
        adn_str = "".join(np.array(['A', 'T', 'C', 'G'])[bases_idx])
        # Cherche les fenêtres de 60 bases contenant TATAAA + ATG + (TAA ou TAG ou TGA)
        pos_tata = adn_str.find("TATAAA")
        while pos_tata != -1 and len(stats["genes_complets"]) < 5:
            extrait = adn_str[pos_tata:pos_tata+60]
            if "ATG" in extrait and any(stop in extrait for stop in ["TAA", "TAG", "TGA"]):
                pos_abs = debut + pos_tata + 1
                if not any(abs(g[0] - pos_abs) < 60 for g in stats["genes_complets"]):
                    stats["genes_complets"].append((pos_abs, extrait, bloc[pos_tata:pos_tata+60]))
            pos_tata = adn_str.find("TATAAA", pos_tata + 1)

        # 3. Chasseur de Palindromes numériques (12 chiffres identiques à l'endroit et à l'envers)
        win_12 = sliding_window_view(bloc, 12)
        pal_idx = np.where(np.all(win_12 == win_12[:, ::-1], axis=1))[0]
        for p in pal_idx:
            if len(stats["palindromes"]) < 10:
                seq_p = "".join(map(str, bloc[p:p+12]))
                if len(set(seq_p)) >= 4: # Évite les suites banales comme 000000000000
                    stats["palindromes"].append((debut + p + 1, seq_p))

        # 4. Géométrie 6x6 (Symétrie miroir binaire équilibrée)
        bits = bloc % 2
        grids_bin = sliding_window_view(bits, 36).reshape(-1, 6, 6)
        sym_idx = np.where(np.all(grids_bin == grids_bin[:, :, ::-1], axis=(1, 2)))[0]
        for s in sym_idx:
            if len(stats["symetries"]) < 4:
                g = grids_bin[s]
                if 0.35 <= np.mean(g) <= 0.65:
                    pos_abs = debut + s + 1
                    if not any(abs(x[0] - pos_abs) < 36 for x in stats["symetries"]):
                        stats["symetries"].append((pos_abs, bloc[s:s+36], bases_idx[s:s+36].reshape(6, 6)))

        print(f"  [Bloc {debut+1:,} -> {fin:,}] OK | Gènes complets: {len(stats['genes_complets'])} | Palindromes: {len(stats['palindromes'])} | Symétries: {len(stats['symetries'])}")

    # --- GÉNÉRATION DU RAPPORT PDF ---
    pages = []
    cover = Image.new("RGB", (1240, 1754), (241, 245, 249))
    dc = ImageDraw.Draw(cover)
    dc.rectangle((0, 0, 1240, 220), fill=(15, 23, 42))
    dc.text((60, 55), "STATION D'ANALYSE UNIVERSELLE", fill=(6, 182, 212), font=font_titre)
    dc.text((60, 115), f"SOURCE : {nom_projet} ({n_total:,} CHIFFRES VERIFIES)", fill=(255, 255, 255), font=font_sous)

    # Synthèse Page 1
    dc.rectangle((60, 270, 1180, 560), fill=(255, 255, 255), outline=(148, 163, 184), width=3)
    dc.text((90, 300), f"1. Record de repetition : '{stats['chiffre_rep']}' repete {stats['max_rep']} fois (Position {stats['pos_rep']:,})", fill=(15, 23, 42), font=font_texte)
    dc.text((90, 360), f"2. Genes complets (TATAAA + ATG + STOP) trouves : {len(stats['genes_complets'])}", fill=(6, 182, 212), font=font_sous)
    dc.text((90, 420), f"3. Palindromes complexes (12 chiffres) trouves : {len(stats['palindromes'])}", fill=(244, 63, 94), font=font_sous)
    dc.text((90, 480), f"4. Motifs geometriques 6x6 symetriques : {len(stats['symetries'])}", fill=(15, 23, 42), font=font_texte)

    # Liste des Palindromes et Gènes sur la Page 1
    y = 610
    dc.text((60, y), "DECOUVERTES GENETIQUES & PALINDROMES :", fill=(15, 23, 42), font=font_sous)
    y += 50
    for pos_g, adn_g, _ in stats["genes_complets"][:3]:
        dc.rectangle((60, y, 1180, y+130), fill=(255, 255, 255), outline=(6, 182, 212), width=2)
        dc.text((80, y+15), f"[GENE COMPLET] Position #{pos_g:,} :", fill=(6, 182, 212), font=font_sous)
        dc.text((80, y+65), adn_g, fill=(15, 23, 42), font=font_code)
        y += 155

    for pos_p, seq_p in stats["palindromes"][:4]:
        dc.text((80, y), f"[PALINDROME] Position #{pos_p:,}  --->  {seq_p}", fill=(244, 63, 94), font=font_code)
        y += 45

    # Pages suivantes : Fiches Artistiques & Sonores
    for i, (pos_s, seq_s, grid_c) in enumerate(stats["symetries"]):
        base_f = f"{dossier}/motif_{pos_s:08d}"
        img_m = Image.fromarray(PALETTE_ADN[grid_c]).resize((560, 560), Image.NEAREST)
        img_m.save(f"{base_f}.png")
        composer_musique(seq_s, f"{base_f}.wav")

        p = Image.new("RGB", (1240, 1754), (255, 255, 255))
        dp = ImageDraw.Draw(p)
        dp.rectangle((0, 0, 1240, 150), fill=(15, 23, 42))
        dp.text((60, 55), f"OEUVRE GEOMETRIQUE #{i+1} | POSITION #{pos_s:,}", fill=(250, 204, 21), font=font_titre)
        p.paste(img_m, (340, 210))
        dp.rectangle((336, 206, 904, 774), outline=(15, 23, 42), width=4)

        adn_s = "".join(np.array(['A', 'T', 'C', 'G'])[seq_s % 4])
        dp.text((80, 840), "SEQUENCE NUMERIQUE (36 chiffres) :", fill=(15, 23, 42), font=font_sous)
        dp.text((80, 885), "".join(map(str, seq_s)), fill=(51, 65, 85), font=font_code)
        dp.text((80, 970), "TRADUCTION ADN :", fill=(15, 23, 42), font=font_sous)
        dp.text((80, 1015), adn_s, fill=(6, 182, 212), font=font_code)
        dp.text((80, 1110), f"PISTE AUDIO GENEREE : ~/pi_lab/{base_f}.wav", fill=(244, 63, 94), font=font_sous)
        pages.append(p)

    pdf_out = f"{dossier}/RAPPORT_{nom_projet}.pdf"
    cover.save(pdf_out, "PDF", resolution=150.0, save_all=True, append_images=pages)
    print(f"\n[SUCCES] Rapport PDF complet genere : ~/pi_lab/{pdf_out}")
    os.system(f"xdg-open ~/pi_lab/{pdf_out} &")

if __name__ == "__main__":
    if len(sys.argv) > 1:
        lancer_station("FICHIER", sys.argv[1])
    else:
        lancer_station("OR_10M")
