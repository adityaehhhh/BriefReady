import Conversation from "../../Conversation";
export default async function Rounds({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Conversation project={(await params).id} />;
}
