import { redirect } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

export default async function LokasiRedirectPage({ params }: Props) {
  const { id } = await params;
  redirect(`/proyek/${id}`);
}
