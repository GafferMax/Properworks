import type { ArrivalConditionInput } from "./api-client";

export const EMPTY_ARRIVAL_CONDITION: ArrivalConditionInput = {
  scratches: "",
  dents: "",
  belongings: "",
};

export const ARRIVAL_CONDITION_FIELDS: ReadonlyArray<{
  key: keyof ArrivalConditionInput;
  label: string;
  placeholder: string;
}> = [
  {
    key: "scratches",
    label: "Baret saat datang",
    placeholder: "Mis. baret halus di pintu kiri",
  },
  {
    key: "dents",
    label: "Penyok saat datang",
    placeholder: "Mis. penyok kecil di bumper belakang",
  },
  {
    key: "belongings",
    label: "Barang di dalam mobil",
    placeholder: "Mis. kacamata di laci depan",
  },
];

export const ARRIVAL_CONDITION_MAX_LENGTH = 500;

/** Shown when the job already existed and its recorded condition was kept. */
export function arrivalConditionNotSavedMessage(woNumber: string): string {
  return `${woNumber} sudah dibuat sebelumnya. Kondisi mobil yang baru diketik BELUM tersimpan. Salin teksnya bila masih diperlukan, lalu tutup formulir check-in.`;
}
