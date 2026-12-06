import sys, time, math
sys.set_int_max_str_digits(1_005_000)

def bs(a, b):
    if b - a == 1:
        if a == 0: P = Q = 1
        else:
            P = (6*a - 5) * (2*a - 1) * (6*a - 1)
            Q = a*a*a * 10939058860032000
        T = P * (13591409 + 545140134*a)
        return P, Q, -T if (a & 1) else T
    m = (a + b) // 2
    P1, Q1, T1 = bs(a, m)
    P2, Q2, T2 = bs(m, b)
    return P1 * P2, Q1 * Q2, Q2 * T1 + P1 * T2

N = 1_000_000
t0 = time.time()
print("1. Génération de Pi (1 000 000 décimales)...")
P, Q, T = bs(0, N // 14 + 10)
pi_int = (Q * 426880 * math.isqrt(10005 * 10**(2*N + 20))) // (T * 10**10)
with open("pi_1m.txt", "w") as f: f.write(str(pi_int)[1:N+1])
print(f"   -> Pi prêt en {time.time()-t0:.2f}s !")

t1 = time.time()
print("2. Génération du Nombre d'Or Phi (1 000 000 décimales)...")
phi_int = (10**N + math.isqrt(5 * 10**(2*N))) // 2
with open("phi_1m.txt", "w") as f: f.write(str(phi_int)[1:N+1])
print(f"   -> Nombre d'Or prêt en {time.time()-t1:.2f}s !")
