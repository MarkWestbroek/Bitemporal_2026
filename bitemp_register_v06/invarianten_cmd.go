package main

// invarianten_cmd.go — `bitemp-go-api invarianten`: de bitemporele invarianten (package
// invarianten) controleren op de database van dit register, zonder iets te wijzigen.
//
// Bedoeld om op een draaiende instantie uit te voeren (bv. `kubectl exec` of `docker exec` in de
// API-container): de binary bevat het model van dat register en kent de database al. De hele
// controle loopt in één alleen-lezen transactie op REPEATABLE READ, dus op één momentopname:
// registraties die tijdens de controle binnenkomen geven geen valse bevindingen, en de controle
// kan niets schrijven, ook niet per ongeluk.
//
// Wijzigingen van vóór een modelwijziging (regel `verweesd`, en typenamen die het model niet meer
// kent) zijn geschiedenis: ze worden gemeld maar zijn geen fout.
//
// Exitcode: 0 = geen fouten (waarschuwingen en geschiedenis mogen), 1 = minstens één fout, 2 = de controle zelf
// mislukte, 44 = database niet bereikbaar.

import (
	"context"
	"fmt"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/invarianten"
)

func invariantenCommando() int {
	db, err := connectToDatabase()
	if err != nil {
		fmt.Println("INVARIANTEN MISLUKT: database niet bereikbaar:", err)
		return handlers.ExitCodeDatabaseNietBereikbaar
	}
	defer db.Close()
	if err := dbBereikbaar(db); err != nil {
		fmt.Println("INVARIANTEN MISLUKT: database niet bereikbaar:", err)
		return handlers.ExitCodeDatabaseNietBereikbaar
	}
	ctx := context.Background()
	// pgdriver kent geen isolatieniveau via sql.TxOptions; daarom als eerste statement.
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		fmt.Println("INVARIANTEN MISLUKT: transactie starten:", err)
		return 2
	}
	defer tx.Rollback() //nolint:errcheck
	if _, err := tx.ExecContext(ctx, "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"); err != nil {
		fmt.Println("INVARIANTEN MISLUKT: alleen-lezen transactie instellen:", err)
		return 2
	}

	res, err := invarianten.Controleer(ctx, tx)
	if err != nil {
		fmt.Println("INVARIANTEN MISLUKT:", err)
		return 2
	}
	fmt.Printf("invarianten: %d typen gecontroleerd, %d zonder tabel overgeslagen, %d controles\n",
		len(res.Gecontroleerd), len(res.Overgeslagen), res.AantalControles)
	if len(res.OnbekendeTypen) > 0 {
		fmt.Printf("typen in wijziging die dit model niet kent (geschiedenis, niet gecontroleerd): %s\n", strings.Join(res.OnbekendeTypen, ", "))
	}
	for _, b := range res.Bevindingen {
		fmt.Println(b)
	}
	fouten := len(res.Fouten())
	verweesd := len(res.Verweesd())
	waarschuwingen := len(res.Bevindingen) - fouten - verweesd
	if fouten > 0 {
		fmt.Printf("INVARIANTEN: %d fout(en), %d waarschuwing(en), %d× geschiedenis van vóór een modelwijziging\n", fouten, waarschuwingen, verweesd)
		return 1
	}
	fmt.Printf("INVARIANTEN OK: geen fouten, %d waarschuwing(en), %d× geschiedenis van vóór een modelwijziging\n", waarschuwingen, verweesd)
	return 0
}
