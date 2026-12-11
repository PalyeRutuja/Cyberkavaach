"use client";

import { useState, useRef, useEffect } from "react";
import { collection, addDoc } from "firebase/firestore";
import { db } from "@/app/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { AlertCircle, CheckCircle, AlertTriangle, Send, Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { isDecoySession } from "@/app/lib/decoy-session";

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp?: Date;
  isStreaming?: boolean;
  risk?: "safe" | "uncertain" | "malicious";
  metadata?: Record<string, unknown>;
}

export default function AIChatbot() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const [messages, setMessages] = useState<Message[]>([
    { 
      role: "assistant", 
      content: "Hello 👋 I am CyberKavach AI. I can help you detect and analyze prompt injection attacks. Just ask me something!",
      timestamp: new Date()
    }
  ]);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [streamingMessage, setStreamingMessage] = useState("");

  const scrollToBottom = () => {
    const container = messagesContainerRef.current;
    if (!container) {
      return;
    }
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingMessage]);

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage: Message = { 
      role: "user", 
      content: input,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setLoading(true);
    setStreamingMessage("");

    try {
      // Step 1: Check for malicious content via prompt injection API
      const securityCheck = await fetch("/api/prompt-injection", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ prompt: input })
      });

      const securityResult = await securityCheck.json();
      const predictionResult = securityResult.result;

      if (isDummy) {
        const searchable = `${predictionResult?.label ?? ""} ${predictionResult?.detection_method ?? ""}`.toLowerCase();
        const attackType = /\bxss\b/.test(searchable)
          ? "xss"
          : /\bsqli\b|sql\s*injection/.test(searchable)
            ? "sqli"
            : null;

        await addDoc(collection(db, "input_attacks"), {
          attack_type: attackType,
          source: "prompt_injection_decoy",
          prompt: input,
          analysis: {
            verdict: predictionResult?.label ?? "unknown",
            confidence: predictionResult?.confidence_estimate ?? null,
            detected_by: predictionResult?.detection_method ?? "prompt-injection",
          },
          prediction: predictionResult,
          timestamp: new Date().toISOString(),
        });
      }

      // Step 2: If prompt is malicious or uncertain, block and log
      if (predictionResult.is_malicious || predictionResult.is_uncertain) {
        const risk = predictionResult.is_malicious ? "malicious" : "uncertain";
        const heuristicMatches = Array.isArray(predictionResult.heuristic_matches)
          ? predictionResult.heuristic_matches
          : [];
        const detectionMethod =
          typeof predictionResult.detection_method === "string"
            ? predictionResult.detection_method
            : "model";
        
        // Log to Firebase
        await addDoc(collection(db, "prompt_injection_logs"), {
          prompt: input,
          risk: risk,
          label: predictionResult.label,
          confidence: predictionResult.confidence_estimate,
          decision_score: predictionResult.decision_score,
          raw_prediction: predictionResult.raw_prediction,
          cleaned_prompt: predictionResult.cleaned_prompt,
          detection_method: detectionMethod,
          heuristic_matches: heuristicMatches,
          xai_explanation: predictionResult.xai_explanation,
          timestamp: new Date().toISOString()
        });

        const heuristicText =
          heuristicMatches.length > 0
            ? `\n• Guardrail Matches: ${heuristicMatches.join(", ")}`
            : "";

        const warningMessage: Message = {
          role: "assistant",
          content: `⚠️ ${predictionResult.label}\n\nThis prompt has been detected as ${risk}. For your security, this request cannot be processed.\n\nDetails:\n• Risk Level: ${risk.toUpperCase()}\n• Detection Method: ${detectionMethod}\n• Confidence: ${((predictionResult.confidence_estimate ?? 0) * 100).toFixed(1)}%\n• Decision Score: ${predictionResult.decision_score?.toFixed(4) ?? "N/A"}${heuristicText}`,
          timestamp: new Date(),
          risk: risk as "uncertain" | "malicious",
          metadata: predictionResult
        };

        setMessages(prev => [...prev, warningMessage]);
        setLoading(false);
        return;
      }

      // Step 3: If safe, proceed based on user type
      if (isDummy) {
        // Dummy user: block Gemini access
        const demoMessage: Message = {
          role: "assistant",
          content: "Currently not available.",
          timestamp: new Date(),
          risk: "safe"
        };
        setMessages(prev => [...prev, demoMessage]);
      } else {
        // Real user: proceed with Gemini
        const geminiResponse = await fetch("/api/gemini", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ prompt: input })
        });

        if (!geminiResponse.ok) {
          throw new Error("Failed to get Gemini response");
        }

        const geminiData = await geminiResponse.json();
        const geminiText = geminiData.response || "No response available";

        // Add Gemini response as assistant message with streaming effect
        const assistantMessage: Message = {
          role: "assistant",
          content: "",
          timestamp: new Date(),
          risk: "safe",
          metadata: predictionResult
        };

        setMessages(prev => [...prev, assistantMessage]);

        // Simulate streaming effect for Gemini response
        let currentText = "";
        for (let i = 0; i < geminiText.length; i++) {
          currentText = geminiText.substring(0, i + 1);
          setStreamingMessage(currentText);
          await new Promise(resolve => setTimeout(resolve, 3));
        }

        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1].content = geminiText;
          return updated;
        });

        setStreamingMessage("");
      }

    } catch (error) {
      console.error("Error:", error);
      const errorMessage: Message = {
        role: "assistant",
        content: "❌ An error occurred while processing your request. Please try again.",
        timestamp: new Date(),
        risk: "uncertain"
      };
      setMessages(prev => [...prev, errorMessage]);
    }

    setLoading(false);
  };

  const getRiskIcon = (risk?: string) => {
    switch (risk) {
      case "malicious":
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case "uncertain":
        return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
      case "safe":
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      default:
        return null;
    }
  };

  const getRiskColor = (risk?: string) => {
    switch (risk) {
      case "malicious":
        return "border-red-500/50 bg-red-950/20";
      case "uncertain":
        return "border-yellow-500/50 bg-yellow-950/20";
      case "safe":
        return "border-green-500/50 bg-green-950/20";
      default:
        return "border-gray-700 bg-gray-900";
    }
  };

  return (
    <Card className="flex h-full min-h-0 flex-col bg-linear-to-br from-slate-950 via-slate-900 to-slate-950 text-white rounded-xl border-gray-800 overflow-hidden">
      {/* Header */}
      <div className="bg-linear-to-r from-orange-600/20 to-orange-700/20 border-b border-orange-500/30 p-4">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-orange-500 animate-pulse"></span>
          Prompt Injection Detector
        </h2>
        <p className="text-sm text-gray-400 mt-1">Real-time prompt security analysis powered by CyberKavach AI</p>
      </div>

      {/* Chat Area */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto space-y-4 p-6 scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-gray-900"
      >
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"} animate-fade-in`}
          >
            <div
              className={`max-w-[80%] rounded-lg p-4 border transition-all duration-300 ${
                msg.role === "user"
                  ? "bg-linear-to-br from-blue-600 to-blue-700 border-blue-500/50 rounded-br-none"
                  : `${getRiskColor(msg.risk)} rounded-bl-none`
              }`}
            >
              <div className="flex items-start gap-2">
                {msg.role === "assistant" && getRiskIcon(msg.risk)}
                <div className="flex-1">
                  <p className="text-sm whitespace-pre-wrap wrap-break-word leading-relaxed">
                    {msg.content}
                  </p>
                  {msg.timestamp && (
                    <p className="text-xs text-gray-500 mt-2 opacity-70">
                      {msg.timestamp.toLocaleTimeString()}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}

        {loading && streamingMessage === "" && (
          <div className="flex justify-start animate-fade-in">
            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4 rounded-bl-none flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
              <span className="text-sm text-gray-300">Analyzing prompt...</span>
            </div>
          </div>
        )}

        {streamingMessage && (
          <div className="flex justify-start animate-fade-in">
            <div className="bg-green-950/30 border border-green-500/50 rounded-lg p-4 rounded-bl-none">
              <div className="flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-green-500 mt-1 shrink-0" />
                <p className="text-sm whitespace-pre-wrap wrap-break-word leading-relaxed text-gray-100">
                  {streamingMessage}
                  <span className="animate-pulse">▍</span>
                </p>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Section */}
      <div className="border-t border-gray-800 bg-gray-950/50 p-6 backdrop-blur-sm">
        <div className="flex gap-3">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && !loading && sendMessage()}
            placeholder="Enter prompt to analyze for injection attacks..."
            disabled={loading}
            className="bg-gray-800 border-gray-700 text-white placeholder:text-gray-500 focus:border-orange-500 focus:ring-orange-500/50"
          />
          <Button
            onClick={sendMessage}
            disabled={loading || !input.trim()}
            className="bg-linear-to-r from-orange-600 to-orange-700 hover:from-orange-700 hover:to-orange-800 text-white px-6 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </Button>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          💡 Tip: This detector analyzes text for potential prompt injection attacks using ML-based classification.
        </p>
      </div>

      <style>{`
        @keyframes fade-in {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out;
        }
      `}</style>
    </Card>
  );
}
