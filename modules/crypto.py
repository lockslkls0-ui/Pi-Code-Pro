import hashlib

def bbp_hex_digit(n):
    def s_term(j, d):
        total = 0.0
        for k in range(d + 1):
            r = 8 * k + j
            total = (total + pow(16, d - k, r) / r) % 1.0
        return (total + (16.0 ** -1) / (8 * (d + 1) + j)) % 1.0
    return int((4 * s_term(1, n) - 2 * s_term(4, n) - s_term(5, n) - s_term(6, n)) % 1.0 * 16)

def obtenir_flux_cle(mot_de_passe, taille):
    base_h = hashlib.sha256(mot_de_passe.encode("utf-8")).digest()
    pos_pi = int.from_bytes(base_h[:4], "big") % 12000
    sel_pi = bytes(bbp_hex_digit(pos_pi + k) * 16 + bbp_hex_digit(pos_pi + k + 16) for k in range(16))
    cle = hashlib.pbkdf2_hmac("sha512", mot_de_passe.encode("utf-8"), sel_pi, 100000, dklen=max(32, taille))
    flux = list()
    for i in range(taille):
        b_pi = bbp_hex_digit(pos_pi + (i % 32)) * 17
        flux.append((cle[i % len(cle)] ^ b_pi ^ (i * 13)) % 256)
    return flux, pos_pi, int.from_bytes(cle[16:20], "big")

def chiffrer(message, mot_de_passe):
    raw = message.encode("utf-8")[:500]
    ln = len(raw)
    clair = list((ln >> 8, ln & 255)) + list(raw) + list((sum(raw) % 256,))
    flux, pos_pi, pos_or = obtenir_flux_cle(mot_de_passe, len(clair))
    return list(clair.pop(0) ^ flux.pop(0) for _ in range(len(flux))), pos_pi, pos_or

def dechiffrer(octets_chiffres, mot_de_passe):
    octs = list(octets_chiffres)
    if len(octs) < 4: return None
    flux, _, _ = obtenir_flux_cle(mot_de_passe, len(octs))
    clair = list(octs.pop(0) ^ flux.pop(0) for _ in range(len(octs)))
    ln = (clair.pop(0) << 8) | clair.pop(0)
    if ln <= 0 or ln > len(clair) - 1: return None
    corps = list(clair.pop(0) for _ in range(ln))
    chk = clair.pop(0)
    if sum(corps) % 256 != chk: return None
    return bytes(corps).decode("utf-8", errors="ignore")
