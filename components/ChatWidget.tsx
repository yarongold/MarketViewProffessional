
import React, { useState, useEffect, useRef } from 'react';
import { Send, X, Bot, User, Loader2, Info } from 'lucide-react';
import { chatAboutArea } from '../services/geminiService';
import DOMPurify from 'dompurify';

interface ChatWidgetProps {
  onClose: () => void;
  locationName: string | null;
}

interface ChatMessage {
  sender: 'user' | 'bot';
  text: string;
  isDisclaimer?: boolean;
}

const CHAT_HISTORY_KEY = 'marketview_chat_history';

const ChatWidget: React.FC<ChatWidgetProps> = ({ onClose, locationName }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const DISCLAIMER_MESSAGE: ChatMessage = {
    sender: 'bot',
    text: `**Disclaimer:** By using this chat, you agree that all external resources provided are recommendations and are outside the scope of MarketView Pro. Always verify information independently.`,
    isDisclaimer: true,
  };

  // Load chat history from localStorage on component mount
  useEffect(() => {
    try {
      const savedHistory = localStorage.getItem(CHAT_HISTORY_KEY);
      let initialMessages: ChatMessage[] = [];
      if (savedHistory) {
        const parsedHistory = JSON.parse(savedHistory);
        // Filter out any old disclaimer messages to ensure only the latest one is shown
        initialMessages = parsedHistory.filter((msg: ChatMessage) => !msg.isDisclaimer);
      }
      // Ensure the disclaimer is always the first message, followed by loaded history
      setMessages([DISCLAIMER_MESSAGE, ...initialMessages]);
    } catch (e) {
      console.error("Failed to load chat history from localStorage:", e);
      // Fallback to just the disclaimer if loading fails
      setMessages([DISCLAIMER_MESSAGE]);
    }
  }, []); // Empty dependency array means this runs only once on mount

  // Save chat history to localStorage whenever messages change
  useEffect(() => {
    try {
      // Filter out the current disclaimer before saving to prevent duplicates if it's re-added on load
      const messagesToSave = messages.filter(msg => !msg.isDisclaimer);
      localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messagesToSave));
    } catch (e) {
      console.error("Failed to save chat history to localStorage:", e);
    }
  }, [messages]); // Runs whenever messages state changes

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!input.trim() || loading) return;

    const userMessage: ChatMessage = { sender: 'user', text: input.trim() };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const botResponse = await chatAboutArea(locationName || 'the current area', input.trim());
      const botMessage: ChatMessage = { sender: 'bot', text: botResponse };
      setMessages((prev) => [...prev, botMessage]);
    } catch (error) {
      console.error('Chat API error:', error);
      setMessages((prev) => [
        ...prev,
        { sender: 'bot', text: 'Oops! Something went wrong. Please try again or rephrase your question.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const renderMessageContent = (text: string, isDisclaimer: boolean = false) => {
    // Basic Markdown support for bold text
    let formattedText = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    // Auto-link URLs
    formattedText = formattedText.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-blue-400 hover:underline">$1</a>');

    // Use DOMPurify to prevent XSS attacks when rendering HTML
    const sanitizedHtml = DOMPurify.sanitize(formattedText, { USE_PROFILES: { html: true } });
    
    return isDisclaimer 
      ? <div className="text-[10px] italic text-slate-500" dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />
      : <div className="text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />;
  };

  return (
    <div className="fixed bottom-4 right-4 z-[5000] w-full max-w-sm h-[80vh] bg-white rounded-3xl shadow-xl flex flex-col transition-all duration-300 animate-in slide-in-from-bottom-8">
      <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-blue-600 text-white rounded-t-[1.5rem] shadow-sm">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <Bot className="w-5 h-5" /> Area Chat Assistant
        </h3>
        <button onClick={onClose} className="p-2 rounded-full hover:bg-white/20 transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] p-3 rounded-2xl shadow-sm ${
                msg.sender === 'user'
                  ? 'bg-blue-600 text-white rounded-br-none'
                  : 'bg-slate-100 text-slate-800 rounded-bl-none'
              } ${msg.isDisclaimer ? 'bg-amber-50 text-amber-900 border border-amber-100 !max-w-full !rounded-xl !text-left' : ''}`}
            >
              {msg.isDisclaimer && <Info className="inline-block w-4 h-4 mr-1 text-amber-600" />}
              {renderMessageContent(msg.text, msg.isDisclaimer)}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="max-w-[80%] p-3 rounded-2xl bg-slate-100 text-slate-800 rounded-bl-none flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
              <span className="text-sm">Typing...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 border-t border-slate-100 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={(e) => {
            if (e.key === 'Enter') handleSendMessage();
          }}
          placeholder="Ask about the area..."
          className="flex-1 px-4 py-2 bg-slate-100 rounded-full text-sm outline-none focus:ring-2 focus:ring-blue-200 text-black"
          disabled={loading}
          aria-label="Chat input"
        />
        <button
          onClick={handleSendMessage}
          className="p-3 bg-blue-600 text-white rounded-full hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          disabled={!input.trim() || loading}
          aria-label="Send message"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

export default ChatWidget;
