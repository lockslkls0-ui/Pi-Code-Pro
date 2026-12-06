import numpy as np
from PIL import Image, ImageDraw, ImageFont
import wave, os
from numpy.lib.stride_tricks import sliding_window_view

# Chargement d'une police lisible sur Linux Mint
try:
    font_titre = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)
    font_sous = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 24)
    font_texte = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 22)
    font_code = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", 22)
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
    duree = 0.11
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

def decoder_texte(seq):
    chars = []
    for i in range(0, len(seq)-1, 2):
        val = seq[i]*10 + seq[i+1]
        chars.append(chr(val) if 32 <= val <= 126 else ".")
    return "".join(chars)

pages_pdf = []

# Page 1 : Couverture et Duel
cover = Image.new("RGB", (1240, 1754), (241, 245, 249))
dc = ImageDraw.Draw(cover)
dc.rectangle((0, 0, 1240, 240), fill=(15, 23, 42))
dc.text((60, 65), "LABORATOIRE D'EXPLORATION MATHEMATIQUE", fill=(6, 182, 212), font=font_titre)
dc.text((60, 130), "DUEL : PI vs NOMBRE D'OR (1 000 000 DECIMALES)", fill=(255, 255, 255), font=font_sous)
y_cover = 290

def analyser_source(nom_projet, fichier_txt):
    global y_cover
    dossier = f"resultats_{nom_projet}"
    os.makedirs(dossier, exist_ok=True)
    print(f"\n=== ANALYSE : {nom_projet} ===")
    
    with open(fichier_txt, "r") as f:
        raw = "".join(c for c in f.read() if c.isdigit())
    digits = np.frombuffer(raw.encode('ascii'), dtype=np.uint8) - 48
    n = len(digits)

    # 1. Répétitions
    diffs = np.diff(digits)
    ch = np.where(diffs != 0)[0] + 1
    starts = np.concatenate(([0], ch))
    lengths = np.concatenate((ch, [n])) - starts
    max_rep = int(np.max(lengths))
    pos_rep = int(starts[np.argmax(lengths)])
    chiffre_rep = int(digits[pos_rep])

    # 2. Entropie (Poches d'ordre sur 36 chiffres)
    sommes = np.sum(sliding_window_view(digits, 36), axis=1)
    s_min, p_min = int(np.min(sommes)), int(np.argmin(sommes))
    s_max, p_max = int(np.max(sommes)), int(np.argmax(sommes))

    # 3. ADN
    bases_idx = digits % 4
    chars_adn = np.array(['A', 'T', 'C', 'G'])[bases_idx]
    adn_str = "".join(chars_adn)
    nb_telo = adn_str.count("TTAGGG")
    nb_start = adn_str.count("ATG")

    # 4. Géométrie 6x6 (36 chiffres) : Symétrie miroir binaire
    bits = digits % 2
    grids_bin = sliding_window_view(bits, 36).reshape(-1, 6, 6)
    grids_adn = sliding_window_view(bases_idx, 36).reshape(-1, 6, 6)
    sym = np.where(np.all(grids_bin == grids_bin[:, :, ::-1], axis=(1, 2)))[0]

    # Encadré sur la page 1
    dc.rectangle((60, y_cover, 1180, y_cover + 640), outline=(148, 163, 184), width=3, fill=(255, 255, 255))
    dc.rectangle((60, y_cover, 1180, y_cover + 70), fill=(30, 41, 59))
    dc.text((90, y_cover + 20), f"CONSTANTE : {nom_projet} ({n:,} decimales analysees)", fill=(250, 204, 21), font=font_sous)
    
    dc.text((90, y_cover + 100), f"1. Record de repetition : '{chiffre_rep}' repete {max_rep} fois (Position {pos_rep+1:,})", fill=(15, 23, 42), font=font_texte)
    dc.text((90, y_cover + 160), f"2. Poche d'ordre max : somme {s_min}/324 a la position {p_min+1:,}", fill=(15, 23, 42), font=font_texte)
    dc.text((90, y_cover + 220), f"3. Poche de chaos max : somme {s_max}/324 a la position {p_max+1:,}", fill=(15, 23, 42), font=font_texte)
    dc.text((90, y_cover + 280), f"4. Genetique : {nb_telo} telomeres 'TTAGGG' et {nb_start} codons 'ATG'", fill=(15, 23, 42), font=font_texte)
    dc.text((90, y_cover + 340), f"5. Geometrie 6x6 : {len(sym)} motifs symetriques parfaits detectes !", fill=(6, 182, 212), font=font_sous)
    
    # Exemple de la poche la plus ordonnée
    seq_ordre = "".join(map(str, digits[p_min:p_min+36]))
    dc.text((90, y_cover + 410), f"Extrait le plus ordonne (Pos {p_min+1:,}) :", fill=(100, 116, 139), font=font_texte)
    dc.text((90, y_cover + 450), seq_ordre, fill=(244, 63, 94), font=font_code)
    y_cover += 700

    # Génération des fiches illustrées (3 par constante)
    saved = 0
    for idx in sym:
        grid_b = grids_bin[idx]
        dens = np.mean(grid_b)
        if 0.30 <= dens <= 0.70:
            seq = digits[idx:idx+36]
            grid_c = grids_adn[idx]
            base_file = f"{dossier}/{nom_projet}_pos_{idx+1:07d}"
            
            img_motif = Image.fromarray(PALETTE_ADN[grid_c]).resize((540, 540), Image.NEAREST)
            img_motif.save(f"{base_file}.png")
            composer_musique(seq, f"{base_file}.wav")

            page = Image.new("RGB", (1240, 1754), (255, 255, 255))
            dp = ImageDraw.Draw(page)
            dp.rectangle((0, 0, 1240, 150), fill=(15, 23, 42))
            dp.text((60, 55), f"DECOUVERTE {nom_projet} | POSITION #{idx+1:,}", fill=(250, 204, 21), font=font_titre)
            
            page.paste(img_motif, (350, 210))
            dp.rectangle((346, 206, 894, 754), outline=(15, 23, 42), width=4)

            seq_str = "".join(map(str, seq))
            adn_seq = adn_str[idx:idx+36]
            txt_ascii = decoder_texte(seq)

            dp.text((80, 820), "1. SEQUENCE NUMERIQUE (36 chiffres) :", fill=(15, 23, 42), font=font_sous)
            dp.text((80, 865), seq_str, fill=(51, 65, 85), font=font_code)

            dp.text((80, 950), "2. TRADUCTION GENETIQUE (A=Bleu, T=Cyan, C=Rose, G=Or) :", fill=(15, 23, 42), font=font_sous)
            dp.text((80, 995), adn_seq, fill=(6, 182, 212), font=font_code)

            dp.text((80, 1080), "3. DECHIFFREMENT TEXTE / ASCII :", fill=(15, 23, 42), font=font_sous)
            dp.text((80, 1125), f"Resultat : {txt_ascii}", fill=(244, 63, 94), font=font_code)

            dp.text((80, 1220), "4. FICHIERS GENERES SUR TON PC :", fill=(15, 23, 42), font=font_sous)
            dp.text((80, 1265), f"Image : ~/pi_lab/{base_file}.png", fill=(51, 65, 85), font=font_texte)
            dp.text((80, 1310), f"Audio : ~/pi_lab/{base_file}.wav", fill=(51, 65, 85), font=font_texte)

            pages_pdf.append(page)
            saved += 1
            print(f"  [OK] Fiche PDF + Image + Son crees : {nom_projet} pos {idx+1:,}")
            if saved >= 3:
                break

analyser_source("PI", "pi_1m.txt")
analyser_source("NOMBRE_DOR", "phi_1m.txt")

pdf_path = "RAPPORT_COMPLET_PI_VS_OR.pdf"
cover.save(pdf_path, "PDF", resolution=150.0, save_all=True, append_images=pages_pdf)
print(f"\n[TERMINÉ] Nouveau rapport de {len(pages_pdf)+1} pages prêt !")
