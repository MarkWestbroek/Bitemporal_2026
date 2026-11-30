package gebruikers

import (
	"strings"
	"testing"
	"time"
)

func TestValideerNieuweNaam(t *testing.T) {
	if msg := valideerNieuweNaam("westbroek.mark", "omnium-koppelaar"); msg != "" {
		t.Fatalf("geldige naam geweigerd: %s", msg)
	}
	if msg := valideerNieuweNaam("a", "a b"); msg == "" {
		t.Fatal("naam met spatie geaccepteerd")
	}
	if msg := valideerNieuweNaam("jan", "jan"); !strings.Contains(msg, "gelijk") {
		t.Fatalf("gelijke naam: %q", msg)
	}
}

func TestWaarschuwingenVoorOudeNaam(t *testing.T) {
	w := waarschuwingenVoorOudeNaam("oud", "nieuw", "oud=koppeling*,component*;ander=x*", "schrijver, oud")
	if len(w) != 2 {
		t.Fatalf("verwacht 2 waarschuwingen, kreeg %v", w)
	}
	if !strings.Contains(w[0], "REGISTRATIE_SCHRIJFFILTER") || !strings.Contains(w[1], "OMNIUM_NAMENS_ACCOUNTS") {
		t.Fatalf("waarschuwingen: %v", w)
	}
	if w := waarschuwingenVoorOudeNaam("oud", "nieuw", "", "schrijver"); len(w) != 0 {
		t.Fatalf("geen waarschuwing verwacht: %v", w)
	}
}

func TestValideerUitnodiging_VasteGebruikersnaam(t *testing.T) {
	in := uitnodigingInvoer{Email: "a@b.nl", Rol: "bouwer", Gebruikersnaam: " omnium-koppelaar "}
	if msg := valideerUitnodiging(&in); msg != "" || in.Gebruikersnaam != "omnium-koppelaar" {
		t.Fatalf("geldig: %q / %q", msg, in.Gebruikersnaam)
	}
	in = uitnodigingInvoer{Email: "a@b.nl", Rol: "bouwer", Gebruikersnaam: "x"}
	if msg := valideerUitnodiging(&in); msg == "" {
		t.Fatal("te korte naam geaccepteerd")
	}
	_, tekst := uitnodigingMail(&uitnodigingInvoer{Rol: "bouwer", Gebruikersnaam: "omnium-koppelaar"}, "mark", "https://x/#t", time.Time{})
	if !strings.Contains(tekst, "Je gebruikersnaam wordt omnium-koppelaar") {
		t.Fatalf("mail noemt de vaste naam niet: %s", tekst)
	}
}
