"use client";
import { CopyIban } from "@/components/client/CopyIban";
import { association } from "@/lib/association";
import { IBAN } from "@/lib/donations";
import { useI18n } from "@/lib/i18n/client";

/**
 * How to give every month by bank transfer: the association's IBAN and, step by step, how to set up a standing order
 * ("transferência periódica") in any Portuguese bank's app. Used after a sponsorship request while the automatic debit is off.
 */
export function StandingOrderSteps({ amount, reference }: { amount: string; reference: string }) {
  const { t } = useI18n();
  const name = association.name;
  return (
    <div className="gn-stack gn-stack--m">
      <CopyIban iban={IBAN} />
      <h3>{t({ pt: "Como criar a transferência mensal", en: "How to set up the monthly transfer", es: "Cómo crear la transferencia mensual", fr: "Comment créer le virement mensuel" })}</h3>
      <p>{t({
        pt: "Faz isto uma vez na app ou no site do seu banco. Depois o banco transfere sozinho todos os meses.",
        en: "You do this once in your bank’s app or website. After that the bank sends it by itself every month.",
        es: "Lo hace una vez en la app o la web de su banco. Después el banco transfiere solo todos los meses.",
        fr: "Vous le faites une seule fois dans l’application ou sur le site de votre banque. Ensuite la banque vire toute seule chaque mois.",
      })}</p>
      <ol className="steps">
        <li><span>{t({ pt: "Abra a app ou o site do seu banco e entre na sua conta.", en: "Open your bank’s app or website and sign in.", es: "Abra la app o la web de su banco y entre en su cuenta.", fr: "Ouvrez l’application ou le site de votre banque et connectez-vous." })}</span></li>
        <li><span>{t({ pt: <>Escolha <strong>Transferências</strong> e depois <strong>Transferência periódica</strong> (em alguns bancos chama-se “agendada” ou “permanente”).</>, en: <>Choose <strong>Transfers</strong>, then <strong>Standing order</strong> (some banks call it a “scheduled” or “recurring” transfer).</>, es: <>Elija <strong>Transferencias</strong> y luego <strong>Transferencia periódica</strong> (en algunos bancos se llama “programada” o “permanente”).</>, fr: <>Choisissez <strong>Virements</strong>, puis <strong>Virement permanent</strong> (certaines banques disent « programmé » ou « périodique »).</> })}</span></li>
        <li><span>{t({ pt: <>No IBAN do destinatário, cole o IBAN acima. No nome, escreva <strong>{name}</strong>.</>, en: <>For the recipient’s IBAN, paste the IBAN above. For the name, write <strong>{name}</strong>.</>, es: <>En el IBAN del destinatario, pegue el IBAN de arriba. En el nombre, escriba <strong>{name}</strong>.</>, fr: <>Pour l’IBAN du bénéficiaire, collez l’IBAN ci-dessus. Pour le nom, écrivez <strong>{name}</strong>.</> })}</span></li>
        <li><span>{t({ pt: <>No valor, escreva <strong>{amount} €</strong>.</>, en: <>For the amount, enter <strong>{amount} €</strong>.</>, es: <>En el importe, escriba <strong>{amount} €</strong>.</>, fr: <>Pour le montant, indiquez <strong>{amount} €</strong>.</> })}</span></li>
        <li><span>{t({ pt: <>Na descrição, escreva <strong>{reference}</strong>, para sabermos que é o seu apadrinhamento.</>, en: <>In the description, write <strong>{reference}</strong>, so we know it is your sponsorship.</>, es: <>En el concepto, escriba <strong>{reference}</strong>, para que sepamos que es su apadrinamiento.</>, fr: <>Dans le libellé, écrivez <strong>{reference}</strong>, pour que nous sachions que c’est votre parrainage.</> })}</span></li>
        <li><span>{t({ pt: <>Na frequência, escolha <strong>Mensal</strong>, o dia do mês que preferir e <strong>sem data de fim</strong>.</>, en: <>For how often, choose <strong>Monthly</strong>, the day of the month you prefer and <strong>no end date</strong>.</>, es: <>En la frecuencia, elija <strong>Mensual</strong>, el día del mes que prefiera y <strong>sin fecha de fin</strong>.</>, fr: <>Pour la fréquence, choisissez <strong>Mensuel</strong>, le jour du mois que vous préférez et <strong>sans date de fin</strong>.</> })}</span></li>
        <li><span>{t({ pt: "Confirme com o código do seu banco. Pronto!", en: "Confirm with your bank’s code. That’s it!", es: "Confirme con el código de su banco. ¡Listo!", fr: "Confirmez avec le code de votre banque. C’est fait !" })}</span></li>
      </ol>
      <p>{t({
        pt: "Prefere não usar a app? Ao balcão do seu banco também tratam disto com estes dados. Pode parar a transferência quando quiser, no mesmo sítio.",
        en: "Rather not use the app? Your bank’s branch can set it up with these details too. You can stop the transfer whenever you like, in the same place.",
        es: "¿Prefiere no usar la app? En la oficina de su banco también lo hacen con estos datos. Puede parar la transferencia cuando quiera, en el mismo sitio.",
        fr: "Vous préférez ne pas utiliser l’application ? Votre agence bancaire peut aussi le faire avec ces informations. Vous pouvez arrêter le virement quand vous voulez, au même endroit.",
      })}</p>
    </div>
  );
}
