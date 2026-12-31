import React, { useRef } from 'react'
import {
  AudioLines,
  Box,
  Calculator,
  Clapperboard,
  Eraser,
  Expand,
  FileAudio,
  FileText,
  Image as Picture,
  Mic,
  Music,
  ScanEye,
} from 'lucide-react'
import { useApp } from './shared'

const pictures = '.png,.jpeg,.jpg,.webp'
export const ideas = [
  {
    id: 'photo',
    gel: 'chat',
    Icon: ScanEye,
    title: 'Ask about a photo',
    accept: 'image/*',
    go: (file) => ['chat', { fresh: true, files: [file] }],
  },
  {
    id: 'data',
    gel: 'chat',
    Icon: Calculator,
    title: 'Add up a spreadsheet',
    accept: '.csv,.tsv',
    go: (file) => ['chat', { fresh: true, files: [file] }],
  },
  {
    id: 'paper',
    gel: 'chat',
    Icon: FileText,
    title: 'Ask a document',
    accept: '.pdf,.docx,.txt,.md,.html,.rtf,.odt',
    go: (file) => ['chat', { fresh: true, files: [file] }],
  },
  {
    id: 'talk',
    gel: 'chat',
    Icon: Mic,
    title: 'Talk out loud',
    go: () => ['chat', { fresh: true, talk: true }],
  },
  {
    id: 'edit',
    gel: 'image',
    Icon: Picture,
    title: 'Change a photo',
    accept: pictures,
    go: (file) => ['image', { preset: 'sd', input: file, initial: '' }],
  },
  {
    id: 'cutout',
    gel: 'image',
    Icon: Eraser,
    title: 'Remove a background',
    accept: pictures,
    go: (file) => ['image', { preset: 'cutout', input: file, run: true }],
  },
  {
    id: 'enlarge',
    gel: 'image',
    Icon: Expand,
    title: 'Enlarge a picture',
    accept: pictures,
    go: (file) => ['image', { preset: 'enlarge', input: file, run: true }],
  },
  {
    id: 'move',
    gel: 'video',
    Icon: Clapperboard,
    title: 'Bring a photo to life',
    accept: pictures,
    go: (file) => ['video', { preset: 'wan22', alive: true, input: file, initial: '' }],
  },
  {
    id: 'solid',
    gel: '3d',
    Icon: Box,
    title: 'Turn a photo into 3D',
    accept: pictures,
    go: (file) => ['3d', { preset: 'mesh', input: file, run: true }],
  },
  {
    id: 'song',
    gel: 'voice',
    Icon: Music,
    title: 'Sing your lyrics',
    go: () => ['voice', { preset: 'song' }],
  },
  {
    id: 'speak',
    gel: 'voice',
    Icon: AudioLines,
    title: 'Read something aloud',
    go: () => ['voice', { preset: 'speech' }],
  },
  {
    id: 'write',
    gel: 'listen',
    Icon: FileAudio,
    title: 'Write down a recording',
    accept: 'audio/*,video/*,.mkv,.opus',
    go: (file) => ['listen', { file }],
  },
]
export default function Ideas({ list = ideas }) {
  const { go } = useApp()
  const picker = useRef(null),
    chosen = useRef(null)
  return (
    <div className="ideas">
      <input
        type="file"
        hidden
        ref={picker}
        onChange={(e) => {
          const [file] = e.target.files
          e.target.value = ''
          if (file) go(...chosen.current.go(file))
        }}
      />
      {list.map((idea, i) => (
        <button
          key={idea.id}
          className="idea"
          data-gel={idea.gel}
          style={{ '--i': i }}
          onClick={() => {
            if (!idea.accept) return go(...idea.go())
            chosen.current = idea
            picker.current.accept = idea.accept
            picker.current.click()
          }}
          onDragOver={(e) => idea.accept && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (idea.accept && e.dataTransfer.files[0]) go(...idea.go(e.dataTransfer.files[0]))
          }}
        >
          <i>
            <idea.Icon />
          </i>
          <span>{idea.title}</span>
        </button>
      ))}
    </div>
  )
}
