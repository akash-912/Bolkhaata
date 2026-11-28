import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, apiErrorMessage } from "../api";
import {
  formatRupees,
  type CustomerDetail,
  type CustomerSummary,
  type DraftItem,
  type ParsedVoiceResult,
} from "../types";

type EntryMode = "credit" | "repayment";
type DraftField = "productName" | "quantity" | "unitPrice";

interface CustomerSearchResponse {
  customers: CustomerSummary[];
}

interface RecognitionAlternativeLike {
  transcript: string;
}

interface RecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: RecognitionAlternativeLike;
}

interface RecognitionEventLike extends Event {
  readonly results: ArrayLike<RecognitionResultLike>;
}

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: Event) => void) | null;
  start(): void;
  stop(): void;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => RecognitionLike;
  webkitSpeechRecognition?: new () => RecognitionLike;
}

const EMPTY_ITEM: DraftItem = {
  productName: "",
  quantity: "",
  unitPrice: "",
};

const POSITIVE_QUANTITY = /^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/;
const POSITIVE_MONEY = /^(?=.*[1-9])\d{1,9}(?:\.\d{1,2})?$/;

function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "hi-IN";
  utterance.rate = 0.94;
  const hindiVoice = window.speechSynthesis
    .getVoices()
    .find((voice) => voice.lang.toLowerCase().startsWith("hi"));
  if (hindiVoice) utterance.voice = hindiVoice;
  window.speechSynthesis.speak(utterance);
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase("en-IN");
}

export function VoiceEntryPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const routeCustomerId = searchParams.get("customerId");
  const routeMode = searchParams.get("mode");
  const [mode, setMode] = useState<EntryMode>(routeMode === "repayment" ? "repayment" : "credit");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerOptions, setCustomerOptions] = useState<CustomerSummary[]>([]);
  const [customerSearchError, setCustomerSearchError] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [repaymentAmount, setRepaymentAmount] = useState("");
  const [note, setNote] = useState("");
  const [transcript, setTranscript] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [clarification, setClarification] = useState("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    if (!routeCustomerId) return;
    api
      .get<CustomerDetail>(`/customers/${routeCustomerId}`)
      .then(({ data }) => {
        if (active) {
          setSelectedCustomer(data);
          setCustomerSearch(data.name);
        }
      })
      .catch((requestError: unknown) => {
        if (active) setCustomerSearchError(apiErrorMessage(requestError));
      });
    return () => {
      active = false;
    };
  }, [routeCustomerId]);

  useEffect(() => {
    let active = true;
    const query = customerSearch.trim();
    if (!query || selectedCustomer?.name === query) {
      setCustomerOptions([]);
      return;
    }

    const timer = window.setTimeout(() => {
      api
        .get<CustomerSearchResponse>("/customers", {
          params: { q: query, page: 1, pageSize: 8 },
        })
        .then(({ data }) => {
          if (active) {
            setCustomerOptions(data.customers);
            setCustomerSearchError("");
          }
        })
        .catch((requestError: unknown) => {
          if (active) setCustomerSearchError(apiErrorMessage(requestError));
        });
    }, 160);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [customerSearch, selectedCustomer]);

  useEffect(
    () => () => {
      if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
      recognitionRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function transcriptionAndParse(audio: Blob) {
    if (!audio.size) {
      setError("No audio was captured. Please try recording again.");
      return;
    }
    setTranscribing(true);
    setError("");
    setStatusMessage("Transcribing your voice…");
    try {
      const formData = new FormData();
      formData.append("audio", audio, "voice-recording.webm");
      formData.append("language", "auto");
      const transcription = await api.post<{ text: string }>("/voice/transcribe", formData);
      const text = transcription.data.text.trim();
      setTranscript(text);
      if (!text) {
        setStatusMessage("No speech was detected. You can type what you said below.");
        return;
      }
      setStatusMessage("Checking the details for your draft…");
      await parseTranscript(text);
    } catch (requestError: unknown) {
      const message = apiErrorMessage(requestError);
      setError(message);
      setStatusMessage("");
      speak(message);
    } finally {
      setTranscribing(false);
    }
  }

  function getTargetIndex(target: string | null, draft: DraftItem[]): number {
    if (!target && draft.length === 1) return 0;
    if (!target) return -1;
    const ordinalIndex: Record<string, number> = {
      first: 0,
      "1st": 0,
      pehli: 0,
      "पहली": 0,
      second: 1,
      "2nd": 1,
      doosri: 1,
      dusri: 1,
      "दूसरी": 1,
      third: 2,
      "3rd": 2,
      teesri: 2,
      "तीसरी": 2,
    };
    const normalizedTarget = normalizedName(target);
    for (const [ordinal, index] of Object.entries(ordinalIndex)) {
      if (normalizedTarget.includes(ordinal) && index < draft.length) return index;
    }
    return draft.findIndex((item) => normalizedName(item.productName).includes(normalizedTarget));
  }

  async function handleOpenCustomer(customerName: string | null) {
    if (!customerName) return;
    const { data } = await api.get<CustomerSearchResponse>("/customers", {
      params: { q: customerName, page: 1, pageSize: 10 },
    });
    const exactMatch = data.customers.find(
      (customer) => normalizedName(customer.name) === normalizedName(customerName),
    );
    if (exactMatch) {
      navigate(`/customers/${exactMatch.id}`);
      return;
    }
    setCustomerSearch(customerName);
    setCustomerOptions(data.customers);
    const message = "Customer nahi mila. Neeche list mein sahi customer chunein.";
    setStatusMessage(message);
    speak(message);
  }

  async function applyParseResult(result: ParsedVoiceResult) {
    setError("");
    setClarification("");
    if (result.customer_name && !selectedCustomer) {
      setCustomerSearch(result.customer_name);
    }

    switch (result.intent) {
      case "OPEN_CUSTOMER":
        await handleOpenCustomer(result.customer_name);
        break;
      case "ADD_CREDIT_ITEMS":
        setMode("credit");
        setItems((current) => [
          ...current,
          ...result.items.map((item) => ({
            productId: item.canonical_product?.id,
            productName: item.canonical_product?.name ?? item.product_mention ?? "",
            quantity: item.quantity ?? "",
            unitPrice: item.unit_price ?? "",
          })),
        ]);
        setStatusMessage("Draft updated. Review and edit every detail before confirming.");
        break;
      case "RECORD_REPAYMENT":
        setMode("repayment");
        if (result.repayment_amount) setRepaymentAmount(result.repayment_amount);
        setStatusMessage("REPAYMENT draft ready. Review the amount before confirming.");
        break;
      case "CORRECT_QUANTITY":
      case "CORRECT_PRICE":
      case "CORRECT_PRODUCT":
      case "DELETE_DRAFT_ITEM": {
        const index = getTargetIndex(result.target_item, items);
        if (index < 0) {
          const message = "Draft item nahi mili. Item ka naam ya number batayein.";
          setStatusMessage(message);
          speak(message);
          break;
        }
        if (result.intent === "DELETE_DRAFT_ITEM") {
          setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
          setStatusMessage("Draft item removed. Koi ledger entry save nahi hui.");
          break;
        }
        if (!result.correction_value) break;
        const field: DraftField =
          result.intent === "CORRECT_QUANTITY"
            ? "quantity"
            : result.intent === "CORRECT_PRICE"
              ? "unitPrice"
              : "productName";
        setItems((current) =>
          current.map((item, itemIndex) => {
            if (itemIndex !== index) return item;
            if (field === "productName") {
              return {
                ...item,
                productName: result.correction_product?.name ?? result.correction_value ?? "",
                productId: result.correction_product?.id,
              };
            }
            return { ...item, [field]: result.correction_value };
          }),
        );
        setStatusMessage("Draft corrected. Please review the updated details.");
        break;
      }
      case "CANCEL_DRAFT":
        setItems([]);
        setRepaymentAmount("");
        setNote("");
        setStatusMessage("Draft cleared. Koi ledger entry save nahi hui.");
        speak("Draft clear ho gaya. Koi CREDIT ya REPAYMENT save nahi hui.");
        break;
      case "UNKNOWN":
        setStatusMessage("I could not identify an action. Please say the customer and details, or edit the draft below.");
        speak("Aap customer aur details dobara bata sakte hain, ya neeche draft edit karein.");
        break;
    }

    if (result.missing_fields.length > 0) {
      const question = result.missing_fields[0].question_hinglish;
      setClarification(question);
      speak(question);
    }
  }

  async function parseTranscript(value = transcript) {
    const cleanTranscript = value.trim();
    if (!cleanTranscript) {
      setError("Say or type a request first.");
      return;
    }
    setParsing(true);
    setError("");
    try {
      const { data } = await api.post<ParsedVoiceResult>("/voice/parse", {
        transcript: cleanTranscript,
        context: {
          ...(selectedCustomer ? { activeCustomerName: selectedCustomer.name } : {}),
          draftItems: items.map((item) => ({
            productName: item.productName || "Unnamed item",
            quantity: item.quantity || null,
            unitPrice: item.unitPrice || null,
          })),
        },
      });
      await applyParseResult(data);
    } catch (requestError: unknown) {
      setError(apiErrorMessage(requestError));
    } finally {
      setParsing(false);
    }
  }

  async function startRecording() {
    setError("");
    setStatusMessage("");
    setTranscript("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported in this browser. Type your request instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : undefined;
      const recorder = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : undefined);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const audio = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        void transcriptionAndParse(audio);
      };
      recorder.start();
      setIsRecording(true);

      const speechWindow = window as SpeechWindow;
      const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
      if (Recognition) {
        const recognition = new Recognition();
        recognition.lang = "hi-IN";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          const words: string[] = [];
          for (let index = 0; index < event.results.length; index += 1) {
            words.push(event.results[index][0].transcript);
          }
          setTranscript(words.join(" ").trim());
        };
        recognition.onerror = () => {
          setStatusMessage("Recording continues. Final transcription will be provided after you stop.");
        };
        recognitionRef.current = recognition;
        recognition.start();
      } else {
        setStatusMessage("Recording. Stop when you have finished speaking.");
      }
    } catch (requestError: unknown) {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      setError(
        requestError instanceof DOMException && requestError.name === "NotAllowedError"
          ? "Microphone access is needed for voice entry. You can type the request instead."
          : "Could not start recording. Please check your microphone and try again.",
      );
    }
  }

  function stopRecording() {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
    setIsRecording(false);
    setStatusMessage("Recording stopped. Preparing transcription…");
  }

  function updateItem(index: number, field: DraftField, value: string) {
    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        if (field === "productName" && item.productId) {
          return { ...item, productName: value, productId: undefined };
        }
        return { ...item, [field]: value };
      }),
    );
  }

  function selectCustomer(customer: CustomerSummary) {
    setSelectedCustomer(customer);
    setCustomerSearch(customer.name);
    setCustomerOptions([]);
    setCustomerSearchError("");
  }

  function updateTranscript(event: ChangeEvent<HTMLTextAreaElement>) {
    setTranscript(event.target.value);
  }

  function idempotencyKey(fingerprint: string): string {
    if (idempotencyRef.current?.fingerprint === fingerprint) return idempotencyRef.current.key;
    const key = crypto.randomUUID();
    idempotencyRef.current = { fingerprint, key };
    return key;
  }

  async function confirmCredit() {
    if (!selectedCustomer) {
      setError("Select a customer before confirming this CREDIT entry.");
      return;
    }
    const payload = {
      customerId: selectedCustomer.id,
      note: note.trim() || undefined,
      items: items.map((item) => ({
        ...(item.productId ? { productId: item.productId } : {}),
        productName: item.productName.trim(),
        quantity: item.quantity.trim(),
        unitPrice: item.unitPrice.trim(),
      })),
    };
    setCommitting(true);
    setError("");
    try {
      await api.post("/ledger/credit", payload, {
        headers: { "Idempotency-Key": idempotencyKey(JSON.stringify(payload)) },
      });
      speak("CREDIT entry manually confirmed and saved.");
      navigate(`/customers/${selectedCustomer.id}`);
    } catch (requestError: unknown) {
      const message = apiErrorMessage(requestError);
      setError(message);
      speak(message);
    } finally {
      setCommitting(false);
    }
  }

  async function confirmRepayment() {
    if (!selectedCustomer) {
      setError("Select a customer before confirming this REPAYMENT.");
      return;
    }
    const payload = {
      customerId: selectedCustomer.id,
      amount: repaymentAmount.trim(),
      note: note.trim() || undefined,
    };
    setCommitting(true);
    setError("");
    try {
      await api.post("/ledger/repayment", payload, {
        headers: { "Idempotency-Key": idempotencyKey(JSON.stringify(payload)) },
      });
      speak("REPAYMENT manually confirmed and saved.");
      navigate(`/customers/${selectedCustomer.id}`);
    } catch (requestError: unknown) {
      const message = apiErrorMessage(requestError);
      setError(message);
      speak(message);
    } finally {
      setCommitting(false);
    }
  }

  const canConfirmCredit =
    Boolean(selectedCustomer) &&
    items.length > 0 &&
    items.every(
      (item) =>
        item.productName.trim().length > 0 &&
        POSITIVE_QUANTITY.test(item.quantity.trim()) &&
        POSITIVE_MONEY.test(item.unitPrice.trim()),
    );
  const canConfirmRepayment =
    Boolean(selectedCustomer) && POSITIVE_MONEY.test(repaymentAmount.trim());

  return (
    <main className="mx-auto max-w-3xl pb-28">
      <div className="mb-6">
        <p className="text-sm font-semibold text-secondary">VOICE + EDITABLE REVIEW</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-text-primary">New entry</h1>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          Speak naturally, review every detail, then confirm manually.
        </p>
      </div>

      <section className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
        <div className="grid grid-cols-2 rounded-xl bg-background p-1">
          <button
            aria-pressed={mode === "credit"}
            className={`min-h-11 rounded-lg px-2 text-sm font-bold transition ${
              mode === "credit" ? "bg-primary text-white shadow-sm" : "text-text-secondary"
            }`}
            onClick={() => setMode("credit")}
            type="button"
          >
            CREDIT
          </button>
          <button
            aria-pressed={mode === "repayment"}
            className={`min-h-11 rounded-lg px-2 text-sm font-bold transition ${
              mode === "repayment" ? "bg-primary text-white shadow-sm" : "text-text-secondary"
            }`}
            onClick={() => setMode("repayment")}
            type="button"
          >
            REPAYMENT
          </button>
        </div>

        <div className="mt-5">
          <label className="block text-sm font-bold text-text-primary" htmlFor="voice-customer">
            Customer
          </label>
          <div className="relative mt-2">
            <input
              autoComplete="off"
              className="min-h-12 w-full rounded-xl border border-border bg-background px-4 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              id="voice-customer"
              onChange={(event) => {
                setCustomerSearch(event.target.value);
                if (selectedCustomer && event.target.value !== selectedCustomer.name) {
                  setSelectedCustomer(null);
                }
              }}
              placeholder="Search customer name or phone"
              value={customerSearch}
            />
            {customerOptions.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-white p-1 shadow-lg">
                {customerOptions.map((customer) => (
                  <li key={customer.id}>
                    <button
                      className="min-h-12 w-full rounded-lg px-3 text-left hover:bg-background"
                      onClick={() => selectCustomer(customer)}
                      type="button"
                    >
                      <span className="block font-semibold text-text-primary">{customer.name}</span>
                      <span className="text-sm text-text-secondary">{customer.phone || "No phone number"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {customerSearchError && <p className="mt-2 text-sm text-error">{customerSearchError}</p>}
          {selectedCustomer && (
            <p className="mt-2 text-sm text-text-secondary">
              Current outstanding CREDIT: <strong className="text-primary">{formatRupees(selectedCustomer.balance)}</strong>
            </p>
          )}
        </div>

        <div className="mt-6 rounded-2xl bg-background p-5 text-center sm:p-6">
          <button
            aria-label={isRecording ? "Stop voice recording" : "Start voice recording"}
            className={`mx-auto flex size-24 items-center justify-center rounded-full text-4xl text-white shadow-md transition focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-primary ${
              isRecording ? "animate-pulse bg-error" : "bg-primary hover:bg-primary/90"
            }`}
            disabled={transcribing || parsing}
            onClick={() => (isRecording ? stopRecording() : void startRecording())}
            type="button"
          >
            <span aria-hidden="true">{isRecording ? "■" : "🎙"}</span>
          </button>
          <p className="mt-4 font-bold text-text-primary">
            {isRecording ? "Listening… tap to stop" : transcribing ? "Transcribing…" : "Tap and speak"}
          </p>
          <p className="mt-1 text-sm text-text-secondary">Hindi, English, or Hinglish</p>
          {statusMessage && <p aria-live="polite" className="mt-3 text-sm font-medium text-primary">{statusMessage}</p>}
        </div>

        <div className="mt-5">
          <label className="block text-sm font-bold text-text-primary" htmlFor="voice-transcript">
            Live transcript
          </label>
          <textarea
            className="mt-2 min-h-24 w-full resize-y rounded-xl border border-border bg-white p-3 leading-6 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            id="voice-transcript"
            onChange={updateTranscript}
            placeholder="Your spoken words appear here. You can edit or type a request."
            value={transcript}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-text-secondary">The transcript creates a draft only; it never saves a transaction.</p>
            <button
              className="min-h-11 rounded-xl border border-primary/20 px-4 text-sm font-bold text-primary hover:bg-primary/5 disabled:opacity-50"
              disabled={!transcript.trim() || parsing || isRecording}
              onClick={() => void parseTranscript()}
              type="button"
            >
              {parsing ? "Reviewing…" : "Review request"}
            </button>
          </div>
        </div>
      </section>

      {(clarification || error) && (
        <div
          aria-live="polite"
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            error ? "border-error/20 bg-error/5 text-error" : "border-secondary/30 bg-secondary/10 text-text-primary"
          }`}
        >
          {error || clarification}
        </div>
      )}

      <section className="mt-6 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 className="text-lg font-bold text-text-primary">
              {mode === "credit" ? "CREDIT item draft" : "REPAYMENT draft"}
            </h2>
            <p className="mt-1 text-sm text-text-secondary">Edit the draft before using the manual confirmation button.</p>
          </div>
          {mode === "credit" && (
            <button
              className="min-h-10 rounded-lg px-3 text-sm font-bold text-primary hover:bg-primary/5"
              onClick={() => setItems((current) => [...current, { ...EMPTY_ITEM }])}
              type="button"
            >
              + Add item
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5">
          {mode === "credit" ? (
            items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
                <p className="font-semibold text-text-primary">No items in this draft</p>
                <p className="mt-1 text-sm text-text-secondary">Speak the items or add one manually.</p>
                <button
                  className="mt-4 min-h-11 rounded-xl bg-background px-4 font-semibold text-primary"
                  onClick={() => setItems([{ ...EMPTY_ITEM }])}
                  type="button"
                >
                  Add first item
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item, index) => (
                  <div className="rounded-xl border border-border bg-background/70 p-3 sm:p-4" key={`${index}-${item.productId ?? item.productName}`}>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wide text-text-secondary">Item {index + 1}</p>
                      <button
                        aria-label={`Delete item ${index + 1}`}
                        className="flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-error hover:bg-error/5"
                        onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[1.4fr_0.7fr_0.8fr]">
                      <label className="text-xs font-semibold text-text-secondary">
                        Product
                        <input
                          className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-text-primary outline-none focus:border-primary"
                          onChange={(event) => updateItem(index, "productName", event.target.value)}
                          placeholder="Product name"
                          value={item.productName}
                        />
                      </label>
                      <label className="text-xs font-semibold text-text-secondary">
                        Quantity
                        <input
                          className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-text-primary outline-none focus:border-primary"
                          inputMode="decimal"
                          onChange={(event) => updateItem(index, "quantity", event.target.value)}
                          placeholder="e.g. 2"
                          value={item.quantity}
                        />
                      </label>
                      <label className="text-xs font-semibold text-text-secondary">
                        Unit price (₹)
                        <input
                          className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-text-primary outline-none focus:border-primary"
                          inputMode="decimal"
                          onChange={(event) => updateItem(index, "unitPrice", event.target.value)}
                          placeholder="e.g. 45.00"
                          value={item.unitPrice}
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <p className="rounded-lg bg-secondary/10 px-3 py-2 text-xs leading-5 text-text-secondary">
                  Final CREDIT total is calculated securely by the server from the confirmed item quantities and prices.
                </p>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <label className="block text-sm font-semibold text-text-primary" htmlFor="repayment-amount">
                REPAYMENT amount
                <span className="relative mt-2 block">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">₹</span>
                  <input
                    className="min-h-14 w-full rounded-xl border border-border bg-background pl-9 pr-4 text-xl font-bold outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    id="repayment-amount"
                    inputMode="decimal"
                    onChange={(event) => setRepaymentAmount(event.target.value)}
                    placeholder="0.00"
                    value={repaymentAmount}
                  />
                </span>
              </label>
              {selectedCustomer && (
                <p className="rounded-xl bg-background px-4 py-3 text-sm text-text-secondary">
                  Outstanding CREDIT: <strong className="text-primary">{formatRupees(selectedCustomer.balance)}</strong>
                </p>
              )}
            </div>
          )}

          <label className="mt-4 block text-sm font-semibold text-text-primary">
            Note <span className="font-normal text-text-secondary">(optional)</span>
            <input
              className="mt-2 min-h-11 w-full rounded-xl border border-border bg-white px-4 font-normal outline-none focus:border-primary"
              onChange={(event) => setNote(event.target.value)}
              placeholder="Add a short note"
              value={note}
            />
          </label>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 px-4 md:sticky md:bottom-4 md:mt-5 md:px-0">
        <div className="mx-auto max-w-3xl rounded-2xl border border-border bg-white/95 p-3 shadow-lg backdrop-blur-sm">
          {mode === "credit" ? (
            <button
              className="min-h-14 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold tracking-wide text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!canConfirmCredit || committing || transcribing || parsing}
              onClick={() => void confirmCredit()}
              type="button"
            >
              {committing ? "SAVING…" : "CONFIRM CREDIT ENTRY"}
            </button>
          ) : (
            <button
              className="min-h-14 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold tracking-wide text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!canConfirmRepayment || committing || transcribing || parsing}
              onClick={() => void confirmRepayment()}
              type="button"
            >
              {committing ? "SAVING…" : "CONFIRM REPAYMENT"}
            </button>
          )}
          <p className="mt-2 text-center text-[11px] leading-4 text-text-secondary">
            Nothing is saved until you press this button.
          </p>
        </div>
      </div>
    </main>
  );
}
