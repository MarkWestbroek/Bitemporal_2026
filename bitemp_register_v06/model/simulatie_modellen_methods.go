package model

// Alle methoden op domein-structs.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import "time"

/* ================================================================
   1. ENTITEITEN — interface-methoden
   ================================================================ */

// SimulatieRun
func (s SimulatieRun) GetID() any              { return s.ID }
func (s SimulatieRun) Metatype() Metatype      { return MetatypeEntiteit }
func (s *SimulatieRun) ClearID()               { s.ID = 0 }
func (s SimulatieRun) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRun) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRun) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRun) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRun) String() string          { return RepresentatieToString(s) }

// SimulatieModeldeel
func (s SimulatieModeldeel) GetID() any              { return s.ID }
func (s SimulatieModeldeel) Metatype() Metatype      { return MetatypeEntiteit }
func (s *SimulatieModeldeel) ClearID()               { s.ID = 0 }
func (s SimulatieModeldeel) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieModeldeel) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieModeldeel) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieModeldeel) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieModeldeel) String() string          { return RepresentatieToString(s) }

/* ================================================================
   2. HUBS (GE + REL) — interface-methoden
   ================================================================ */

// SimulatieRun_SimulatieRunKenmerk
func (ss SimulatieRun_SimulatieRunKenmerk) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunKenmerk) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunKenmerk) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunKenmerk) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunKenmerk) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunKenmerk) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunKenmerk) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunKenmerk) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunVerloop
func (ss SimulatieRun_SimulatieRunVerloop) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunVerloop) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunVerloop) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunVerloop) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunVerloop) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunVerloop) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunVerloop) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunVerloop) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunVastgezet
func (ss SimulatieRun_SimulatieRunVastgezet) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunVastgezet) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunVastgezet) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunVastgezet) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunVastgezet) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunVastgezet) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunVastgezet) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunVastgezet) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunVerwachting
func (ss SimulatieRun_SimulatieRunVerwachting) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunVerwachting) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunVerwachting) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunVerwachting) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunVerwachting) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunVerwachting) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunVerwachting) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunVerwachting) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunInvoer
func (ss SimulatieRun_SimulatieRunInvoer) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunInvoer) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunInvoer) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunInvoer) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunInvoer) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunInvoer) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunInvoer) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunInvoer) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunStap
func (ss SimulatieRun_SimulatieRunStap) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunStap) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunStap) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunStap) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunStap) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunStap) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunStap) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunStap) String() string          { return RepresentatieToString(ss) }

// SimulatieRun_SimulatieRunBestand
func (ss SimulatieRun_SimulatieRunBestand) GetID() any              { return ss.Rel_ID }
func (ss SimulatieRun_SimulatieRunBestand) Metatype() Metatype      { return MetatypeGegevenselement }
func (ss *SimulatieRun_SimulatieRunBestand) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieRun_SimulatieRunBestand) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieRun_SimulatieRunBestand) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieRun_SimulatieRunBestand) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieRun_SimulatieRunBestand) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieRun_SimulatieRunBestand) String() string          { return RepresentatieToString(ss) }

// SimulatieRunDeelVan
func (s SimulatieRunDeelVan) GetID() any              { return s.Rel_ID }
func (s SimulatieRunDeelVan) Metatype() Metatype      { return MetatypeRelatie }
func (s *SimulatieRunDeelVan) ClearID()               { s.Rel_ID = 0 }
func (s SimulatieRunDeelVan) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRunDeelVan) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRunDeelVan) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRunDeelVan) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRunDeelVan) String() string          { return RepresentatieToString(s) }

// SimulatieRunUitgevoerdDoor
func (s SimulatieRunUitgevoerdDoor) GetID() any              { return s.Rel_ID }
func (s SimulatieRunUitgevoerdDoor) Metatype() Metatype      { return MetatypeRelatie }
func (s *SimulatieRunUitgevoerdDoor) ClearID()               { s.Rel_ID = 0 }
func (s SimulatieRunUitgevoerdDoor) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRunUitgevoerdDoor) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRunUitgevoerdDoor) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRunUitgevoerdDoor) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRunUitgevoerdDoor) String() string          { return RepresentatieToString(s) }

// SimulatieRunDraaideOp
func (s SimulatieRunDraaideOp) GetID() any              { return s.Rel_ID }
func (s SimulatieRunDraaideOp) Metatype() Metatype      { return MetatypeRelatie }
func (s *SimulatieRunDraaideOp) ClearID()               { s.Rel_ID = 0 }
func (s SimulatieRunDraaideOp) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRunDraaideOp) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRunDraaideOp) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRunDraaideOp) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRunDraaideOp) String() string          { return RepresentatieToString(s) }

// SimulatieModeldeel_SimulatieModeldeelStand
func (ss SimulatieModeldeel_SimulatieModeldeelStand) GetID() any { return ss.Rel_ID }
func (ss SimulatieModeldeel_SimulatieModeldeelStand) Metatype() Metatype {
	return MetatypeGegevenselement
}
func (ss *SimulatieModeldeel_SimulatieModeldeelStand) ClearID()               { ss.Rel_ID = 0 }
func (ss SimulatieModeldeel_SimulatieModeldeelStand) GetOpvoer() *time.Time   { return ss.Opvoer }
func (ss *SimulatieModeldeel_SimulatieModeldeelStand) SetOpvoer(t *time.Time) { ss.Opvoer = t }
func (ss SimulatieModeldeel_SimulatieModeldeelStand) GetAfvoer() *time.Time   { return ss.Afvoer }
func (ss *SimulatieModeldeel_SimulatieModeldeelStand) SetAfvoer(t *time.Time) { ss.Afvoer = t }
func (ss SimulatieModeldeel_SimulatieModeldeelStand) String() string {
	return RepresentatieToString(ss)
}

/* ================================================================
   3. _DATA — interface-methoden
   ================================================================ */

// SimulatieRun_SimulatieRunKenmerk_Data
func (d SimulatieRun_SimulatieRunKenmerk_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunKenmerk_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunKenmerk_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunKenmerk_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunKenmerk_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunKenmerk_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunKenmerk_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunKenmerk_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunVerloop_Data
func (d SimulatieRun_SimulatieRunVerloop_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunVerloop_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunVerloop_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunVerloop_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunVerloop_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunVerloop_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunVerloop_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunVerloop_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunVastgezet_Data
func (d SimulatieRun_SimulatieRunVastgezet_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunVastgezet_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunVastgezet_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunVastgezet_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunVastgezet_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunVastgezet_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunVastgezet_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunVastgezet_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunVerwachting_Data
func (d SimulatieRun_SimulatieRunVerwachting_Data) GetID() any { return d.Versie }
func (d SimulatieRun_SimulatieRunVerwachting_Data) Metatype() Metatype {
	return MetatypeGegevenselement
}
func (d *SimulatieRun_SimulatieRunVerwachting_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunVerwachting_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunVerwachting_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunVerwachting_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunVerwachting_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunVerwachting_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunInvoer_Data
func (d SimulatieRun_SimulatieRunInvoer_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunInvoer_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunInvoer_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunInvoer_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunInvoer_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunInvoer_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunInvoer_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunInvoer_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunStap_Data
func (d SimulatieRun_SimulatieRunStap_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunStap_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunStap_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunStap_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunStap_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunStap_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunStap_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunStap_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRun_SimulatieRunBestand_Data
func (d SimulatieRun_SimulatieRunBestand_Data) GetID() any              { return d.Versie }
func (d SimulatieRun_SimulatieRunBestand_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRun_SimulatieRunBestand_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRun_SimulatieRunBestand_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRun_SimulatieRunBestand_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRun_SimulatieRunBestand_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRun_SimulatieRunBestand_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRun_SimulatieRunBestand_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRunDeelVan_Data
func (d SimulatieRunDeelVan_Data) GetID() any              { return d.Versie }
func (d SimulatieRunDeelVan_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRunDeelVan_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRunDeelVan_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRunDeelVan_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRunDeelVan_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRunDeelVan_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRunDeelVan_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRunUitgevoerdDoor_Data
func (d SimulatieRunUitgevoerdDoor_Data) GetID() any              { return d.Versie }
func (d SimulatieRunUitgevoerdDoor_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRunUitgevoerdDoor_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRunUitgevoerdDoor_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRunUitgevoerdDoor_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRunUitgevoerdDoor_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRunUitgevoerdDoor_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRunUitgevoerdDoor_Data) String() string          { return RepresentatieToString(d) }

// SimulatieRunDraaideOp_Data
func (d SimulatieRunDraaideOp_Data) GetID() any              { return d.Versie }
func (d SimulatieRunDraaideOp_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *SimulatieRunDraaideOp_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieRunDraaideOp_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieRunDraaideOp_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieRunDraaideOp_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieRunDraaideOp_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieRunDraaideOp_Data) String() string          { return RepresentatieToString(d) }

// SimulatieModeldeel_SimulatieModeldeelStand_Data
func (d SimulatieModeldeel_SimulatieModeldeelStand_Data) GetID() any { return d.Versie }
func (d SimulatieModeldeel_SimulatieModeldeelStand_Data) Metatype() Metatype {
	return MetatypeGegevenselement
}
func (d *SimulatieModeldeel_SimulatieModeldeelStand_Data) ClearID()               { d.Versie = 0 }
func (d SimulatieModeldeel_SimulatieModeldeelStand_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *SimulatieModeldeel_SimulatieModeldeelStand_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d SimulatieModeldeel_SimulatieModeldeelStand_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *SimulatieModeldeel_SimulatieModeldeelStand_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d SimulatieModeldeel_SimulatieModeldeelStand_Data) String() string {
	return RepresentatieToString(d)
}

/* ================================================================
   4. _AANVANG/_EINDE (entiteits-plumbing) — interface-methoden
   ================================================================ */

// SimulatieRun_Aanvang
func (s SimulatieRun_Aanvang) GetID() any              { return s.Versie }
func (s SimulatieRun_Aanvang) Metatype() Metatype      { return MetatypeGegevenselement }
func (s *SimulatieRun_Aanvang) ClearID()               { s.Versie = 0 }
func (s SimulatieRun_Aanvang) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRun_Aanvang) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRun_Aanvang) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRun_Aanvang) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRun_Aanvang) String() string          { return RepresentatieToString(s) }

// SimulatieRun_Einde
func (s SimulatieRun_Einde) GetID() any              { return s.Versie }
func (s SimulatieRun_Einde) Metatype() Metatype      { return MetatypeGegevenselement }
func (s *SimulatieRun_Einde) ClearID()               { s.Versie = 0 }
func (s SimulatieRun_Einde) GetOpvoer() *time.Time   { return s.Opvoer }
func (s *SimulatieRun_Einde) SetOpvoer(t *time.Time) { s.Opvoer = t }
func (s SimulatieRun_Einde) GetAfvoer() *time.Time   { return s.Afvoer }
func (s *SimulatieRun_Einde) SetAfvoer(t *time.Time) { s.Afvoer = t }
func (s SimulatieRun_Einde) String() string          { return RepresentatieToString(s) }

/* ================================================================
   5. _AANVANG/_EINDE (hub-level plumbing) — interface-methoden
   ================================================================ */

/* ================================================================
   6. _INPUT — interface-methoden (no-op opvoer/afvoer)
   ================================================================ */

// SimulatieRun_SimulatieRunKenmerk_Input
func (i SimulatieRun_SimulatieRunKenmerk_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunKenmerk_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunKenmerk_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunKenmerk_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunKenmerk_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunKenmerk_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunKenmerk_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunKenmerk_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunVerloop_Input
func (i SimulatieRun_SimulatieRunVerloop_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunVerloop_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunVerloop_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunVerloop_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVerloop_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVerloop_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVerloop_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVerloop_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunVastgezet_Input
func (i SimulatieRun_SimulatieRunVastgezet_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunVastgezet_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunVastgezet_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunVastgezet_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVastgezet_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVastgezet_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVastgezet_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVastgezet_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunVerwachting_Input
func (i SimulatieRun_SimulatieRunVerwachting_Input) GetID() any { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunVerwachting_Input) Metatype() Metatype {
	return MetatypeGegevenselement
}
func (i *SimulatieRun_SimulatieRunVerwachting_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunVerwachting_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVerwachting_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVerwachting_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunVerwachting_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunVerwachting_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunInvoer_Input
func (i SimulatieRun_SimulatieRunInvoer_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunInvoer_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunInvoer_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunInvoer_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunInvoer_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunInvoer_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunInvoer_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunInvoer_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunStap_Input
func (i SimulatieRun_SimulatieRunStap_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunStap_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunStap_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunStap_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunStap_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunStap_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunStap_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunStap_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRun_SimulatieRunBestand_Input
func (i SimulatieRun_SimulatieRunBestand_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRun_SimulatieRunBestand_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *SimulatieRun_SimulatieRunBestand_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRun_SimulatieRunBestand_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunBestand_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunBestand_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRun_SimulatieRunBestand_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRun_SimulatieRunBestand_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRunDeelVan_Input
func (i SimulatieRunDeelVan_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRunDeelVan_Input) Metatype() Metatype      { return MetatypeRelatie }
func (i *SimulatieRunDeelVan_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRunDeelVan_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRunDeelVan_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRunDeelVan_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRunDeelVan_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRunDeelVan_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRunUitgevoerdDoor_Input
func (i SimulatieRunUitgevoerdDoor_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRunUitgevoerdDoor_Input) Metatype() Metatype      { return MetatypeRelatie }
func (i *SimulatieRunUitgevoerdDoor_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRunUitgevoerdDoor_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRunUitgevoerdDoor_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRunUitgevoerdDoor_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRunUitgevoerdDoor_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRunUitgevoerdDoor_Input) String() string          { return RepresentatieToString(i) }

// SimulatieRunDraaideOp_Input
func (i SimulatieRunDraaideOp_Input) GetID() any              { return i.Rel_ID }
func (i SimulatieRunDraaideOp_Input) Metatype() Metatype      { return MetatypeRelatie }
func (i *SimulatieRunDraaideOp_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieRunDraaideOp_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieRunDraaideOp_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieRunDraaideOp_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieRunDraaideOp_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieRunDraaideOp_Input) String() string          { return RepresentatieToString(i) }

// SimulatieModeldeel_SimulatieModeldeelStand_Input
func (i SimulatieModeldeel_SimulatieModeldeelStand_Input) GetID() any { return i.Rel_ID }
func (i SimulatieModeldeel_SimulatieModeldeelStand_Input) Metatype() Metatype {
	return MetatypeGegevenselement
}
func (i *SimulatieModeldeel_SimulatieModeldeelStand_Input) ClearID()               { i.Rel_ID = 0 }
func (i SimulatieModeldeel_SimulatieModeldeelStand_Input) GetOpvoer() *time.Time   { return nil }
func (i *SimulatieModeldeel_SimulatieModeldeelStand_Input) SetOpvoer(t *time.Time) {}
func (i SimulatieModeldeel_SimulatieModeldeelStand_Input) GetAfvoer() *time.Time   { return nil }
func (i *SimulatieModeldeel_SimulatieModeldeelStand_Input) SetAfvoer(t *time.Time) {}
func (i SimulatieModeldeel_SimulatieModeldeelStand_Input) String() string {
	return RepresentatieToString(i)
}

/* ================================================================
   7. GeefOnderliggendeGegevenselementen — ENTITEITEN
   ================================================================ */

func (s *SimulatieRun) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0)
	for idx := range s.SimulatieRunKenmerken {
		if s.SimulatieRunKenmerken[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunKenmerken[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunKenmerk", Representatie: &s.SimulatieRunKenmerken[idx]})
	}
	for idx := range s.SimulatieRunVerlopen {
		if s.SimulatieRunVerlopen[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunVerlopen[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVerloop", Representatie: &s.SimulatieRunVerlopen[idx]})
	}
	for idx := range s.SimulatieRunVastgezet {
		if s.SimulatieRunVastgezet[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunVastgezet[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVastgezet", Representatie: &s.SimulatieRunVastgezet[idx]})
	}
	for idx := range s.SimulatieRunVerwachtingen {
		if s.SimulatieRunVerwachtingen[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunVerwachtingen[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVerwachting", Representatie: &s.SimulatieRunVerwachtingen[idx]})
	}
	for idx := range s.SimulatieRunInvoeren {
		if s.SimulatieRunInvoeren[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunInvoeren[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunInvoer", Representatie: &s.SimulatieRunInvoeren[idx]})
	}
	for idx := range s.SimulatieRunStappen {
		if s.SimulatieRunStappen[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunStappen[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunStap", Representatie: &s.SimulatieRunStappen[idx]})
	}
	for idx := range s.SimulatieRunBestanden {
		if s.SimulatieRunBestanden[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunBestanden[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunBestand", Representatie: &s.SimulatieRunBestanden[idx]})
	}
	for idx := range s.SimulatieRunDelenVan {
		if s.SimulatieRunDelenVan[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunDelenVan[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunDeelVan", Representatie: &s.SimulatieRunDelenVan[idx]})
	}
	for idx := range s.SimulatieRunUitgevoerdDoor {
		if s.SimulatieRunUitgevoerdDoor[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunUitgevoerdDoor[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunUitgevoerdDoor", Representatie: &s.SimulatieRunUitgevoerdDoor[idx]})
	}
	for idx := range s.SimulatieRunDraaideOp {
		if s.SimulatieRunDraaideOp[idx].SimulatieRun_ID == 0 {
			s.SimulatieRunDraaideOp[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunDraaideOp", Representatie: &s.SimulatieRunDraaideOp[idx]})
	}
	for idx := range s.Aanvang {
		if s.Aanvang[idx].SimulatieRun_ID == 0 {
			s.Aanvang[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_Aanvang", Representatie: &s.Aanvang[idx]})
	}
	for idx := range s.Einde {
		if s.Einde[idx].SimulatieRun_ID == 0 {
			s.Einde[idx].SimulatieRun_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_Einde", Representatie: &s.Einde[idx]})
	}
	return result
}

func (s *SimulatieModeldeel) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0)
	for idx := range s.SimulatieModeldeelStanden {
		if s.SimulatieModeldeelStanden[idx].SimulatieModeldeel_ID == 0 {
			s.SimulatieModeldeelStanden[idx].SimulatieModeldeel_ID = s.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieModeldeel_SimulatieModeldeelStand", Representatie: &s.SimulatieModeldeelStanden[idx]})
	}
	return result
}

/* ================================================================
   8. GeefOnderliggendeGegevenselementen — HUBS
   ================================================================ */

func (h *SimulatieRun_SimulatieRunKenmerk) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunKenmerk_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunVerloop) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVerloop_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunVastgezet) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVastgezet_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunVerwachting) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunVerwachting_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunInvoer) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunInvoer_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunStap) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunStap_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRun_SimulatieRunBestand) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRun_SimulatieRunBestand_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRunDeelVan) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunDeelVan_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRunUitgevoerdDoor) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunUitgevoerdDoor_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieRunDraaideOp) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieRun_ID == 0 {
			h.Data[i].SimulatieRun_ID = h.SimulatieRun_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieRunDraaideOp_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *SimulatieModeldeel_SimulatieModeldeelStand) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].SimulatieModeldeel_ID == 0 {
			h.Data[i].SimulatieModeldeel_ID = h.SimulatieModeldeel_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "SimulatieModeldeel_SimulatieModeldeelStand_Data", Representatie: &h.Data[i]})
	}
	return result
}
