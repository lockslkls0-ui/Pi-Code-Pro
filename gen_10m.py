import sys, time, math
sys.set_int_max_str_digits(10_005_000)

def bs(a, b):
    if b - a == 1:
        if a == 0:
            P = Q = 1
        else:
            P = (6*a - 5) * (2*a - 1) * (6*a - 1)
            Q = a*a*a * 10939058860032000
        T = P * (13591409 + 545140134*a)
        if a & 1:
            T = -T
        return P, Q, T
    m = (a + b) // 2
    P1, Q1, T1 = bs(a, m)
    P2, Q2, T2 = bs(m, b)
    return P1 * P2, Q1 * Q2, Q2 * T1 + P1 * T2

digits = 10_000_000
print(f"Calcul local de {digits:,} décimales exactes (Chudnovsky C-BigInt)...")
t0 = time.time()
terms = digits // 14 + 10
P, Q, T = bs(0, terms)
one_sq = 10 ** (2 * digits + 20)
sqrt_10005 = math.isqrt(10005 * one_sq)
pi_int = (Q * 426880 * sqrt_10005) // (T * (10 ** 10))
pi_str = str(pi_int)[:digits + 1]

with open("pi_10m.txt", "w") as f:
    f.write("3." + pi_str[1:] + "\n")

print(f"[SUCCÈS] {digits:,} décimales générées en {time.time() - t0:.2f}s dans pi_10m.txt !")
