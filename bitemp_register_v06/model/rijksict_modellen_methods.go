package model

// Alle methoden op domein-structs.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import "time"

/* ================================================================
   1. ENTITEITEN — interface-methoden
   ================================================================ */

// IctProject
func (i IctProject) GetID() any              { return i.ID }
func (i IctProject) Metatype() Metatype      { return MetatypeEntiteit }
func (i *IctProject) ClearID()               { i.ID = 0 }
func (i IctProject) GetOpvoer() *time.Time   { return i.Opvoer }
func (i *IctProject) SetOpvoer(t *time.Time) { i.Opvoer = t }
func (i IctProject) GetAfvoer() *time.Time   { return i.Afvoer }
func (i *IctProject) SetAfvoer(t *time.Time) { i.Afvoer = t }
func (i IctProject) String() string          { return RepresentatieToString(i) }

/* ================================================================
   2. HUBS (GE + REL) — interface-methoden
   ================================================================ */

// IctProject_Projectgegevens
func (ip IctProject_Projectgegevens) GetID() any              { return ip.Rel_ID }
func (ip IctProject_Projectgegevens) Metatype() Metatype      { return MetatypeGegevenselement }
func (ip *IctProject_Projectgegevens) ClearID()               { ip.Rel_ID = 0 }
func (ip IctProject_Projectgegevens) GetOpvoer() *time.Time   { return ip.Opvoer }
func (ip *IctProject_Projectgegevens) SetOpvoer(t *time.Time) { ip.Opvoer = t }
func (ip IctProject_Projectgegevens) GetAfvoer() *time.Time   { return ip.Afvoer }
func (ip *IctProject_Projectgegevens) SetAfvoer(t *time.Time) { ip.Afvoer = t }
func (ip IctProject_Projectgegevens) String() string          { return RepresentatieToString(ip) }

// IctProject_Projectaanpak
func (ip IctProject_Projectaanpak) GetID() any              { return ip.Rel_ID }
func (ip IctProject_Projectaanpak) Metatype() Metatype      { return MetatypeGegevenselement }
func (ip *IctProject_Projectaanpak) ClearID()               { ip.Rel_ID = 0 }
func (ip IctProject_Projectaanpak) GetOpvoer() *time.Time   { return ip.Opvoer }
func (ip *IctProject_Projectaanpak) SetOpvoer(t *time.Time) { ip.Opvoer = t }
func (ip IctProject_Projectaanpak) GetAfvoer() *time.Time   { return ip.Afvoer }
func (ip *IctProject_Projectaanpak) SetAfvoer(t *time.Time) { ip.Afvoer = t }
func (ip IctProject_Projectaanpak) String() string          { return RepresentatieToString(ip) }

// IctProject_Projectstatus
func (ip IctProject_Projectstatus) GetID() any              { return ip.Rel_ID }
func (ip IctProject_Projectstatus) Metatype() Metatype      { return MetatypeGegevenselement }
func (ip *IctProject_Projectstatus) ClearID()               { ip.Rel_ID = 0 }
func (ip IctProject_Projectstatus) GetOpvoer() *time.Time   { return ip.Opvoer }
func (ip *IctProject_Projectstatus) SetOpvoer(t *time.Time) { ip.Opvoer = t }
func (ip IctProject_Projectstatus) GetAfvoer() *time.Time   { return ip.Afvoer }
func (ip *IctProject_Projectstatus) SetAfvoer(t *time.Time) { ip.Afvoer = t }
func (ip IctProject_Projectstatus) String() string          { return RepresentatieToString(ip) }

// IctProject_Projectkosten
func (ip IctProject_Projectkosten) GetID() any              { return ip.Rel_ID }
func (ip IctProject_Projectkosten) Metatype() Metatype      { return MetatypeGegevenselement }
func (ip *IctProject_Projectkosten) ClearID()               { ip.Rel_ID = 0 }
func (ip IctProject_Projectkosten) GetOpvoer() *time.Time   { return ip.Opvoer }
func (ip *IctProject_Projectkosten) SetOpvoer(t *time.Time) { ip.Opvoer = t }
func (ip IctProject_Projectkosten) GetAfvoer() *time.Time   { return ip.Afvoer }
func (ip *IctProject_Projectkosten) SetAfvoer(t *time.Time) { ip.Afvoer = t }
func (ip IctProject_Projectkosten) String() string          { return RepresentatieToString(ip) }

// IctProject_Rapportage
func (ir IctProject_Rapportage) GetID() any              { return ir.Rel_ID }
func (ir IctProject_Rapportage) Metatype() Metatype      { return MetatypeGegevenselement }
func (ir *IctProject_Rapportage) ClearID()               { ir.Rel_ID = 0 }
func (ir IctProject_Rapportage) GetOpvoer() *time.Time   { return ir.Opvoer }
func (ir *IctProject_Rapportage) SetOpvoer(t *time.Time) { ir.Opvoer = t }
func (ir IctProject_Rapportage) GetAfvoer() *time.Time   { return ir.Afvoer }
func (ir *IctProject_Rapportage) SetAfvoer(t *time.Time) { ir.Afvoer = t }
func (ir IctProject_Rapportage) String() string          { return RepresentatieToString(ir) }

// IctProject_Ontwikkelpartij
func (io IctProject_Ontwikkelpartij) GetID() any              { return io.Rel_ID }
func (io IctProject_Ontwikkelpartij) Metatype() Metatype      { return MetatypeGegevenselement }
func (io *IctProject_Ontwikkelpartij) ClearID()               { io.Rel_ID = 0 }
func (io IctProject_Ontwikkelpartij) GetOpvoer() *time.Time   { return io.Opvoer }
func (io *IctProject_Ontwikkelpartij) SetOpvoer(t *time.Time) { io.Opvoer = t }
func (io IctProject_Ontwikkelpartij) GetAfvoer() *time.Time   { return io.Afvoer }
func (io *IctProject_Ontwikkelpartij) SetAfvoer(t *time.Time) { io.Afvoer = t }
func (io IctProject_Ontwikkelpartij) String() string          { return RepresentatieToString(io) }

/* ================================================================
   3. _DATA — interface-methoden
   ================================================================ */

// IctProject_Projectgegevens_Data
func (d IctProject_Projectgegevens_Data) GetID() any              { return d.Versie }
func (d IctProject_Projectgegevens_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Projectgegevens_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Projectgegevens_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Projectgegevens_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Projectgegevens_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Projectgegevens_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Projectgegevens_Data) String() string          { return RepresentatieToString(d) }

// IctProject_Projectaanpak_Data
func (d IctProject_Projectaanpak_Data) GetID() any              { return d.Versie }
func (d IctProject_Projectaanpak_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Projectaanpak_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Projectaanpak_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Projectaanpak_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Projectaanpak_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Projectaanpak_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Projectaanpak_Data) String() string          { return RepresentatieToString(d) }

// IctProject_Projectstatus_Data
func (d IctProject_Projectstatus_Data) GetID() any              { return d.Versie }
func (d IctProject_Projectstatus_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Projectstatus_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Projectstatus_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Projectstatus_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Projectstatus_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Projectstatus_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Projectstatus_Data) String() string          { return RepresentatieToString(d) }

// IctProject_Projectkosten_Data
func (d IctProject_Projectkosten_Data) GetID() any              { return d.Versie }
func (d IctProject_Projectkosten_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Projectkosten_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Projectkosten_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Projectkosten_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Projectkosten_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Projectkosten_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Projectkosten_Data) String() string          { return RepresentatieToString(d) }

// IctProject_Rapportage_Data
func (d IctProject_Rapportage_Data) GetID() any              { return d.Versie }
func (d IctProject_Rapportage_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Rapportage_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Rapportage_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Rapportage_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Rapportage_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Rapportage_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Rapportage_Data) String() string          { return RepresentatieToString(d) }

// IctProject_Ontwikkelpartij_Data
func (d IctProject_Ontwikkelpartij_Data) GetID() any              { return d.Versie }
func (d IctProject_Ontwikkelpartij_Data) Metatype() Metatype      { return MetatypeGegevenselement }
func (d *IctProject_Ontwikkelpartij_Data) ClearID()               { d.Versie = 0 }
func (d IctProject_Ontwikkelpartij_Data) GetOpvoer() *time.Time   { return d.Opvoer }
func (d *IctProject_Ontwikkelpartij_Data) SetOpvoer(t *time.Time) { d.Opvoer = t }
func (d IctProject_Ontwikkelpartij_Data) GetAfvoer() *time.Time   { return d.Afvoer }
func (d *IctProject_Ontwikkelpartij_Data) SetAfvoer(t *time.Time) { d.Afvoer = t }
func (d IctProject_Ontwikkelpartij_Data) String() string          { return RepresentatieToString(d) }

/* ================================================================
   4. _AANVANG/_EINDE (entiteits-plumbing) — interface-methoden
   ================================================================ */

/* ================================================================
   5. _AANVANG/_EINDE (hub-level plumbing) — interface-methoden
   ================================================================ */

/* ================================================================
   6. _INPUT — interface-methoden (no-op opvoer/afvoer)
   ================================================================ */

// IctProject_Projectgegevens_Input
func (i IctProject_Projectgegevens_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Projectgegevens_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Projectgegevens_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Projectgegevens_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Projectgegevens_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Projectgegevens_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Projectgegevens_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Projectgegevens_Input) String() string          { return RepresentatieToString(i) }

// IctProject_Projectaanpak_Input
func (i IctProject_Projectaanpak_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Projectaanpak_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Projectaanpak_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Projectaanpak_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Projectaanpak_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Projectaanpak_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Projectaanpak_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Projectaanpak_Input) String() string          { return RepresentatieToString(i) }

// IctProject_Projectstatus_Input
func (i IctProject_Projectstatus_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Projectstatus_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Projectstatus_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Projectstatus_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Projectstatus_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Projectstatus_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Projectstatus_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Projectstatus_Input) String() string          { return RepresentatieToString(i) }

// IctProject_Projectkosten_Input
func (i IctProject_Projectkosten_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Projectkosten_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Projectkosten_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Projectkosten_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Projectkosten_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Projectkosten_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Projectkosten_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Projectkosten_Input) String() string          { return RepresentatieToString(i) }

// IctProject_Rapportage_Input
func (i IctProject_Rapportage_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Rapportage_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Rapportage_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Rapportage_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Rapportage_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Rapportage_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Rapportage_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Rapportage_Input) String() string          { return RepresentatieToString(i) }

// IctProject_Ontwikkelpartij_Input
func (i IctProject_Ontwikkelpartij_Input) GetID() any              { return i.Rel_ID }
func (i IctProject_Ontwikkelpartij_Input) Metatype() Metatype      { return MetatypeGegevenselement }
func (i *IctProject_Ontwikkelpartij_Input) ClearID()               { i.Rel_ID = 0 }
func (i IctProject_Ontwikkelpartij_Input) GetOpvoer() *time.Time   { return nil }
func (i *IctProject_Ontwikkelpartij_Input) SetOpvoer(t *time.Time) {}
func (i IctProject_Ontwikkelpartij_Input) GetAfvoer() *time.Time   { return nil }
func (i *IctProject_Ontwikkelpartij_Input) SetAfvoer(t *time.Time) {}
func (i IctProject_Ontwikkelpartij_Input) String() string          { return RepresentatieToString(i) }

/* ================================================================
   7. GeefOnderliggendeGegevenselementen — ENTITEITEN
   ================================================================ */

func (i *IctProject) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0)
	for idx := range i.IctProjectgegevens {
		if i.IctProjectgegevens[idx].IctProject_ID == 0 {
			i.IctProjectgegevens[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectgegevens", Representatie: &i.IctProjectgegevens[idx]})
	}
	for idx := range i.IctProjectaanpakken {
		if i.IctProjectaanpakken[idx].IctProject_ID == 0 {
			i.IctProjectaanpakken[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectaanpak", Representatie: &i.IctProjectaanpakken[idx]})
	}
	for idx := range i.IctProjectstatussen {
		if i.IctProjectstatussen[idx].IctProject_ID == 0 {
			i.IctProjectstatussen[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectstatus", Representatie: &i.IctProjectstatussen[idx]})
	}
	for idx := range i.IctProjectkosten {
		if i.IctProjectkosten[idx].IctProject_ID == 0 {
			i.IctProjectkosten[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectkosten", Representatie: &i.IctProjectkosten[idx]})
	}
	for idx := range i.IctRapportages {
		if i.IctRapportages[idx].IctProject_ID == 0 {
			i.IctRapportages[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Rapportage", Representatie: &i.IctRapportages[idx]})
	}
	for idx := range i.IctOntwikkelpartijen {
		if i.IctOntwikkelpartijen[idx].IctProject_ID == 0 {
			i.IctOntwikkelpartijen[idx].IctProject_ID = i.ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Ontwikkelpartij", Representatie: &i.IctOntwikkelpartijen[idx]})
	}
	return result
}

/* ================================================================
   8. GeefOnderliggendeGegevenselementen — HUBS
   ================================================================ */

func (h *IctProject_Projectgegevens) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectgegevens_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *IctProject_Projectaanpak) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectaanpak_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *IctProject_Projectstatus) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectstatus_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *IctProject_Projectkosten) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Projectkosten_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *IctProject_Rapportage) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Rapportage_Data", Representatie: &h.Data[i]})
	}
	return result
}

func (h *IctProject_Ontwikkelpartij) GeefOnderliggendeGegevenselementen() []OnderliggendeRepresentatie {
	result := make([]OnderliggendeRepresentatie, 0, len(h.Data))
	for i := range h.Data {
		if h.Data[i].IctProject_ID == 0 {
			h.Data[i].IctProject_ID = h.IctProject_ID
		}
		if h.Data[i].Rel_ID == 0 {
			h.Data[i].Rel_ID = h.Rel_ID
		}
		result = append(result, OnderliggendeRepresentatie{Typenaam: "IctProject_Ontwikkelpartij_Data", Representatie: &h.Data[i]})
	}
	return result
}
