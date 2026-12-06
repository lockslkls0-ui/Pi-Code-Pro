import time
from decimal import Decimal, getcontext

def calculer_pi(nb_decimales):
    print(f"Calcul de {nb_decimales:,} décimales de Pi (Algorithme de Chudnovsky)...")
    t0 = time.time()
    getcontext().prec = nb_decimales + 10
    C = 426880 * Decimal(10005).sqrt()
    K = 6
    M = 1
    X = 1
    L = 13591409
    S = L
    for i in range(1, nb_decimales // 14 + 2):
        M = (K**3 - 16*K) * M // i**3 
        L += 545140134
        X *= -262537412640768000
        S += Decimal(M * L) / X
        K += 12
    pi_str = str(C / S)[:nb_decimales + 2]
    with open("pi_10m.txt", "w") as f:
        f.write(pi_str)
    print(f"-> Terminé en {time.time() - t0:.2f}s ! Fichier pi_10m.txt prêt.")

# On commence avec 1 million de décimales (ultra rapide pour tester notre scanner)
calculer_pi(1_000_000)
