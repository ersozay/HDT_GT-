"""
SpatialPhysicsNet — CNN (mekânsal patch) + MLP (merkez piksel fiziği) hibrit ağı.

  [k×k patch: DEM, eğim, akış, ∇PGA] → Conv2d+BN+SiLU ×3 (+MaxPool) → Flatten → Linear(64)
                                                                              │
  [merkez piksel tablo öznitelikleri: c', φ', Ky, PGA, log Dn, …] ────────────┤ concat
                                                                              ▼
                              MLP: Linear+BN+SiLU+Dropout (256→128→64→32) → Sigmoid → P

Girdi tek tensördür: x = [tablo (n_tab) | düzleştirilmiş patch (C·k·k)]. Böylece
PINNTrainer, PhysicsPathSampler (yalnız tablo sütunlarını oynatır) ve metrikler
LandslidePINN ile aynı arayüzle çalışır.

Deplasman çıkışı öğrenilmez: envanterde deplasman etiketi yoktur. Deplasman
Newmark (Jibson 2007 / rijit blok zaman-tanım) fiziğinden hesaplanır.
"""
import torch
import torch.nn as nn


def _conv(cin, cout):
    return nn.Sequential(nn.Conv2d(cin, cout, 3, padding=1), nn.BatchNorm2d(cout), nn.SiLU())


class SpatialPhysicsNet(nn.Module):
    def __init__(self, n_tab: int, channels: int = 4, size: int = 11,
                 dropout_rates: tuple[float, float, float] = (0.30, 0.25, 0.20)):
        super().__init__()
        self.n_tab, self.channels, self.size = n_tab, channels, size
        self.cnn = nn.Sequential(
            _conv(channels, 16), _conv(16, 32), nn.MaxPool2d(2), _conv(32, 32),
            nn.Flatten(), nn.Linear(32 * (size // 2) ** 2, 64), nn.SiLU(),
        )
        d1, d2, d3 = dropout_rates
        dims = [64 + n_tab, 256, 128, 64]
        layers = []
        for (a, b), d in zip(zip(dims[:-1], dims[1:]), (d1, d2, d3)):
            layers += [nn.Linear(a, b), nn.BatchNorm1d(b), nn.SiLU(), nn.Dropout(d)]
        self.mlp = nn.Sequential(*layers, nn.Linear(64, 32), nn.SiLU(), nn.Linear(32, 1), nn.Sigmoid())

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        tab = x[:, :self.n_tab]
        patch = x[:, self.n_tab:].reshape(-1, self.channels, self.size, self.size)
        return self.mlp(torch.cat([self.cnn(patch), tab], dim=1))

    def count_parameters(self) -> int:
        return sum(p.numel() for p in self.parameters() if p.requires_grad)
