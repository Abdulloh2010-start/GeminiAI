import { useState, useEffect, useRef } from 'react';
import { assets } from '../assets/assets';

export default function Main({ isLoadingChat, messages, onSend, onBotReply, onToggleMobileSidebar, user, onOpenProfileModal }) {
  const [input, setInput] = useState('');
  const [imageBase64, setImageBase64] = useState(null);
  const [botTyping, setBotTyping] = useState(false);
  const [displayedMessages, setDisplayedMessages] = useState([]);
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);
  const currentChatIdRef = useRef(null);

  useEffect(() => setDisplayedMessages(messages), [messages]);
  useEffect(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), [displayedMessages, botTyping, isLoadingChat]);

  const getUserDisplayName = () => {
    if (user?.displayName) return user.displayName.split(' ')[0];
    if (user?.email) return user.email.split('@')[0];
    return 'Пользователь';
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setImageBase64(reader.result);
    reader.readAsDataURL(file);
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current.ondataavailable = (event) => audioChunksRef.current.push(event.data);
      mediaRecorderRef.current.start();
      setIsRecording(true);
    } catch {
      alert('Не удалось получить доступ к микрофону.');
    }
  };

  const stopRecording = async () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);

      const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
      const formData = new FormData();
      formData.append('file', audioBlob, 'audio.webm');
      formData.append('model', 'whisper-1');

      try {
        const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${import.meta.env.VITE_API_KEY}` },
          body: formData
        });

        if (!res.ok) throw new Error('Ошибка конвертации аудио');
        const data = await res.json();
        if (data.text) {
          setInput(data.text);
          handleSend();
        }
      } catch {
        alert('Ошибка при конвертации аудио в текст.');
      }
    }
  };

  const handleSend = async () => {
    if (!input.trim() && !imageBase64) return;
    if (!user || botTyping) return;

    const messagesToSend = [];
    if (input.trim()) messagesToSend.push({ type: "input_text", text: input });
    if (imageBase64) messagesToSend.push({ type: "input_image", image_url: imageBase64 });

    setDisplayedMessages(prev => [
      ...prev,
      { sender: 'user', text: input || '', image: imageBase64 }
    ]);

    setInput('');
    setImageBase64(null);
    setBotTyping(true);

    try {
      const apiKey = import.meta.env.VITE_API_KEY;
      const apiUrl = import.meta.env.VITE_API_URL;
      if (!apiKey || !apiUrl) throw new Error('Отсутствуют VITE_API_KEY или VITE_API_URL');

      const requestBody = {
        model: "gpt-4.1-mini",
        input: [{ role: "user", content: messagesToSend }]
      };

      setDisplayedMessages(prev => [...prev, { sender: 'bot', text: '...' }]);

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestBody)
      });

      if (!res.ok) throw new Error('Ошибка API: ' + res.status);
      const data = await res.json();

      const botContent = data.output?.[0]?.content || [];
      const botText = botContent.filter(c => c.type === 'output_text').map(c => c.text).join('\n');

      setDisplayedMessages(prev => {
        const newArr = [...prev];
        if (newArr.length > 0 && newArr[newArr.length - 1].sender === 'bot') {
          newArr[newArr.length - 1] = { sender: 'bot', text: botText || '' };
        } else {
          newArr.push({ sender: 'bot', text: botText || '' });
        }
        return newArr;
      });

      setBotTyping(false);
      onBotReply(currentChatIdRef.current, botText || '');
    } catch {
      setBotTyping(false);
      setDisplayedMessages(prev => [...prev, { sender: 'bot', text: 'Произошла ошибка при получении ответа от AI.' }]);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex-1 flex flex-col h-screen bg-white">
      <div className="w-full px-5 pt-5 pb-2 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <img src={assets.menu_icon} alt="Меню" className="w-6 cursor-pointer sm:hidden" onClick={onToggleMobileSidebar} />
          <p className="text-xl font-medium text-[#202123]">Gemini</p>
        </div>
        {user && (
          <div className="flex items-center gap-2 cursor-pointer" onClick={onOpenProfileModal}>
            {user.photoURL ? (
              <img src={user.photoURL} alt="Аватар пользователя" className="w-9 h-9 rounded-full object-cover" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-500 flex items-center justify-center text-white text-sm font-semibold">{user.email ? user.email[0].toUpperCase() : 'U'}</div>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 pb-20">
        <div className="max-w-3xl mx-auto flex flex-col gap-4">
          {displayedMessages.length === 0 && !isLoadingChat && (
            <h1 className="text-2xl sm:text-3xl text-center mt-60 text-transparent bg-clip-text bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 font-semibold">
              Здравствуйте, {getUserDisplayName()}!
            </h1>
          )}
          {displayedMessages.map((msg, i) => {
            const isUser = msg.sender === 'user';
            return (
              <div key={i} className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {isUser && <div className="w-[30px] h-[30px] flex-shrink-0 order-2">
                  <img src={user?.photoURL || assets.user_icon} alt="Пользователь" className="w-full h-full rounded-full object-cover" />
                </div>}
                {!isUser && <div className="w-[30px] h-[30px] flex-shrink-0">
                  <img src={assets.gemini_icon} alt="Gemini" className="w-full h-full rounded-full object-cover" />
                </div>}
                <div className={`px-4 py-3 text-sm sm:text-base whitespace-pre-wrap break-words rounded-2xl max-w-[80%] ${isUser ? 'bg-blue-500 text-white rounded-tr-sm' : 'bg-gray-100 text-gray-900 rounded-tl-sm'}`}>
                  {msg.text && <p>{msg.text}</p>}
                  {msg.image && (
                    <div className="mt-2">
                      <p className="text-xs text-gray-500 mb-1">Фотография</p>
                      <img src={msg.image} alt="Загруженное изображение" className="rounded-xl max-w-xs" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {isLoadingChat && displayedMessages.length === 0 && <div className="text-center text-gray-400 text-sm animate-pulse">Загрузка чата...</div>}
          {botTyping && displayedMessages.length > 0 && <div className="text-center text-gray-400 text-sm animate-pulse">Бот печатает...</div>}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="sticky bottom-0 bg-white z-10 p-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex flex-col gap-2 bg-[#f0f4f9] rounded-2xl px-4 py-2 shadow-md">
            {imageBase64 && (
              <div className="flex items-center gap-2 p-2 bg-gray-200 rounded-lg">
                <p className="text-xs text-gray-500">Фотография</p>
                <img src={imageBase64} alt="Предпросмотр" className="h-12 w-12 object-cover rounded-md" />
                <button onClick={() => setImageBase64(null)} className="p-3 rounded-full hover:bg-gray-300 cursor-pointer">
                  <img src={assets.close_icon} alt="Удалить" className="w-5 h-5" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-3">
              <button onClick={() => fileInputRef.current.click()} className="text-sm text-blue-500 p-2 rounded-full hover:bg-gray-200 cursor-pointer">
                <img src={assets.gallery_icon} alt="Галерея" className='w-[20px] h-[20px] cursor-pointer' />
              </button>
              <button onClick={isRecording ? stopRecording : startRecording} className={`w-9 h-9 flex cursor-pointer items-center justify-center rounded-full transition ${isRecording ? 'bg-red-500 animate-pulse' : 'hover:bg-gray-200'}`}>
                <img src={isRecording ? assets.mic_off_icon : assets.mic_icon} alt="Голос" className="w-5" />
              </button>
              <textarea rows={1} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyPress} placeholder="Спросить Gemini..." className="flex-1 resize-none bg-transparent outline-none text-sm sm:text-base text-[#202123] max-h-[150px] overflow-y-auto py-2" />
              <input type="file" accept="image/*" onChange={handleImageUpload} ref={fileInputRef} className="hidden" />
              <button onClick={handleSend} disabled={botTyping || isLoadingChat || (!input.trim() && !imageBase64)} className={`w-9 h-9 flex items-center justify-center rounded-full transition ${botTyping || isLoadingChat || (!input.trim() && !imageBase64) ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}>
                <img src={assets.send_icon} alt="Отправить" className="w-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}