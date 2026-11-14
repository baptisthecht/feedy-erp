import Foundation

/// Teintes des mois de la direction « Saison » (5 nov. 2026), partagées par l'app (`MonthPalette`), les widgets et
/// l'Apple Watch : (teinte claire, encre sur la teinte claire, teinte sombre, encre sur la teinte sombre), de janvier
/// à décembre, en hexadécimal sRGB.
public enum MonthTones {
    public static let all: [(UInt32, UInt32, UInt32, UInt32)] = [
        (0xDCE6F0, 0x1E3346, 0x1B2733, 0xC9DAEA),   // janvier : givre
        (0xF3D6DC, 0x4A1E2A, 0x2F1C21, 0xEDC6CF),   // février : rose pâle
        (0xDDE8CF, 0x2E4220, 0x212A1A, 0xCFE0BD),   // mars : sauge
        (0xE3DCF2, 0x352B52, 0x24203A, 0xD6CCF0),   // avril : lilas
        (0xF6E6A8, 0x4A3B05, 0x2E2810, 0xEFDC94),   // mai : beurre
        (0xFBD9C2, 0x5A2E12, 0x33231A, 0xF6C9AA),   // juin : pêche
        (0xC9E6EE, 0x123F4C, 0x16282E, 0xB5DCE7),   // juillet : lagon
        (0xEEDDBF, 0x4B3815, 0x2C2519, 0xE8D2A8),   // août : sable
        (0xE2E1C4, 0x3D3C16, 0x26261A, 0xD6D4AE),   // septembre : olive clair
        (0xF5D2A8, 0x5A3008, 0x33230F, 0xF0C08C),   // octobre : ambre
        (0xF2CDBE, 0x3A1D13, 0x3A2119, 0xF2CDBE),   // novembre : brique douce
        (0xCFE0D6, 0x173A2B, 0x18281F, 0xBFD8C9),   // décembre : sapin
    ]

    /// Mois de couleur d'après l'accent publié pour les widgets (« m11 ») ; nil pour un ancien accent.
    public static func month(fromAccent accent: String?) -> Int? {
        guard let accent, accent.hasPrefix("m"), let m = Int(accent.dropFirst()), (1...12).contains(m) else { return nil }
        return m
    }
}
